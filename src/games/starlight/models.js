// Stylists, runway muses, couture and the shop's own export model.
// One 21-bone skeleton carries every body, garment and hairstyle. Bones rest without
// rotation, so poses are written as limb directions and simple turns.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DYES, PIECES, SLOTS } from "./wardrobe.js";
import { copyTexture } from "../../art.js";

const TAU = Math.PI * 2, clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp, ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const L = [["clav", 2, .0269, 1.8309, .0304], ["arm", 0, .1786, 1.8123, .0236], ["fore", 0, .3868, 1.5841, .035], ["hand", 0, .5227, 1.435, .2116]], G = [["thigh", 0, .1081, 1.2834, .0167], ["shin", 0, .1715, .7452, .0527], ["foot", 0, .2073, .1729, .0169], ["toe", 0, .2211, .028, .0766]];
const chain = (list, side, sign, root) => list.map(([n, , x, y, z], i) => ({ name: n + side, parent: i ? list[i - 1][0] + side : root, at: [x * sign, y, z] }));
export const REST = [
  { name: "hips", parent: null, at: [0, 1.3311, -.072] }, { name: "spine", parent: "hips", at: [0, 1.3788, -.0277] }, { name: "chest", parent: "spine", at: [0, 1.5573, .0084] }, { name: "neck", parent: "chest", at: [0, 1.9126, .0005] }, { name: "head", parent: "neck", at: [0, 2.0578, .0427] },
  ...chain(L, "L", 1, "chest"), ...chain(L, "R", -1, "chest"), ...chain(G, "L", 1, "hips"), ...chain(G, "R", -1, "hips"),
];
export const BONE = Object.fromEntries(REST.map((b, i) => [b.name, i]));
const PARENT = REST.map((b) => b.parent === null ? -1 : BONE[b.parent]);
const NEXT = { armL: "foreL", foreL: "handL", armR: "foreR", foreR: "handR", thighL: "shinL", shinL: "footL", footL: "toeL", thighR: "shinR", shinR: "footR", footR: "toeR" };
const DIR = Object.fromEntries(Object.entries(NEXT).map(([a, b]) => [a, new T.Vector3(...REST[BONE[b]].at).sub(new T.Vector3(...REST[BONE[a]].at)).normalize()]));
const LIMBS = Object.keys(NEXT), TURNS = ["hips", "spine", "chest", "neck", "head", "handL", "handR", "toeL", "toeR", "clavL", "clavR"];
export const HEIGHT = 2.2187;

// ---- poses ------------------------------------------------------------------
// Limbs are directions in model space: +x is the figure's left, +y up, +z forward.
const legs = { thighL: [.10, -1, .02], shinL: [.05, -1, -.04], thighR: [-.10, -1, .02], shinR: [-.05, -1, -.04] };
const hang = { armL: [.40, -1, .02], foreL: [.16, -1, .30], armR: [-.40, -1, .02], foreR: [-.16, -1, .30] };
const hipR = { armR: [-.78, -.62, -.25], foreR: [.72, -.42, .42], handR: [0, .3, .2] }, hipL = { armL: [.78, -.62, -.25], foreL: [-.72, -.42, .42], handL: [0, -.3, -.2] };
const contra = { hips: [0, .08, -.07], spine: [0, -.04, .05], chest: [0, -.06, .06], thighL: [.24, -1, .16], shinL: [.10, -1, -.10], thighR: [-.02, -1, .0], shinR: [-.05, -1, -.02] };
export const POSES = {
  stand: { ...legs, ...hang },
  idle: { ...hang, ...contra, ...hipR, head: [.02, -.10, -.03] },
  left: { ...contra, ...hipL, hips: [0, -.12, .12], spine: [0, .02, -.06], chest: [.02, .10, -.12], armR: [-1, .34, .10], foreR: [-1, .62, .12], handR: [0, 0, .3], head: [-.06, -.42, .06], thighR: [-.36, -1, .16], shinR: [-.18, -1, -.10], thighL: [-.02, -1, 0], shinL: [.05, -1, -.02] },
  up: { ...legs, hips: [-.05, 0, 0], spine: [-.05, 0, 0], chest: [-.10, 0, 0], armL: [.52, 1, .06], foreL: [.05, 1, .02], armR: [-.52, 1, .06], foreR: [-.05, 1, .02], clavL: [0, 0, .18], clavR: [0, 0, -.18], head: [-.20, 0, 0], thighL: [.03, -1, .16], shinL: [-.03, -1, -.06], thighR: [-.05, -1, -.04], shinR: [-.02, -1, -.12] },
  down: { hips: [.10, .20, 0], spine: [.10, 0, 0], chest: [.05, -.12, .04], thighL: [.30, -1, .62], shinL: [.02, -1, -.46], thighR: [-.16, -1, .22], shinR: [-.04, -1, -.62], armL: [.86, -.52, .10], foreL: [.92, -.30, .34], armR: [-.86, -.52, .10], foreR: [-.92, -.30, .34], head: [.16, -.10, 0] },
  pose: { ...contra, ...hipR, hips: [0, .26, -.13], spine: [-.04, 0, .06], chest: [-.10, -.10, .10], armL: [.82, .86, -.08], foreL: [-.86, .60, -.20], handL: [0, 0, .5], clavL: [0, 0, .16], head: [-.10, .30, -.12] },
  twirl: { ...legs, armL: [1, .16, .10], foreL: [.95, .42, .22], armR: [-1, .30, -.05], foreR: [-.6, .95, .05], chest: [-.08, 0, .05], head: [-.10, .20, 0], thighL: [.05, -1, .34], shinL: [-.12, -1, -.52], thighR: [-.02, -1, 0], shinR: [0, -1, -.02] },
  finale: { ...contra, ...hipL, hips: [0, -.16, .13], spine: [-.02, 0, -.05], chest: [-.10, .08, -.12], armR: [-.55, 1, .08], foreR: [-.30, 1, .12], clavR: [0, 0, -.2], handR: [0, 0, .2], head: [-.16, -.16, .10], thighR: [-.30, -1, .20], shinR: [-.10, -1, -.12], thighL: [0, -1, 0], shinL: [.04, -1, -.02] },
  // Studio work.
  carry: { ...legs, armL: [.42, -.90, .34], foreL: [-.20, .12, 1], armR: [-.42, -.90, .34], foreR: [.20, .12, 1], chest: [-.05, 0, 0] },
  sew: { ...legs, spine: [.12, 0, 0], chest: [.16, 0, 0], armL: [.34, -.92, .62], foreL: [-.12, -.24, 1], armR: [-.34, -.92, .62], foreR: [.12, -.24, 1], head: [.26, 0, 0] },
  reach: { ...legs, armL: [.38, -.12, 1], foreL: [-.02, .30, 1], armR: [-.38, -.12, 1], foreR: [.02, .30, 1], chest: [.04, 0, 0] },
  cheer: { ...legs, armL: [.62, .72, .24], foreL: [.10, 1, .10], armR: [-.62, .72, .24], foreR: [-.10, 1, .10], chest: [-.08, 0, 0], head: [-.12, 0, 0] },
  hold: { ...legs, armL: [.34, -1, .22], foreL: [-.62, .10, .70], armR: [-.34, -1, .22], foreR: [.62, .10, .70] },
  clap: { ...legs, armL: [.42, -.74, .60], foreL: [-.52, .52, .72], armR: [-.42, -.74, .60], foreR: [.52, .52, .72], head: [.02, 0, 0] },
};
const swap = (n) => n.endsWith("L") ? n.slice(0, -1) + "R" : n.endsWith("R") ? n.slice(0, -1) + "L" : n;
const mirror = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [swap(k), LIMBS.includes(k) ? [-v[0], v[1], v[2]] : [v[0], -v[1], -v[2]]]));
POSES.right = mirror(POSES.left);
for (const k of ["pose", "finale", "idle"]) POSES[k + "2"] = mirror(POSES[k]);
export const CUE_POSE = ["left", "right", "up", "down", "pose", "twirl", "finale"];

/** Catwalk stride or a studio jog, as a pose. `run` blends between the two. */
const vector = (a, x, y, z) => { a[0] = x; a[1] = y; a[2] = z; };
export function stride(phase, run = 0, amount = 1, out = {}) {
  const s = Math.sin(phase), c = Math.cos(phase), a = amount * mix(.42, .72, run), k = amount * mix(.9, 1.5, run);
  const x = mix(.02, .10, run), y = mix(-.05, .04, run), lift = amount * mix(.55, 1.25, run);
  vector(out.thighL ??= [], x, -1, s * a);
  vector(out.shinL ??= [], y, -1, s * a * .8 - Math.max(0, c) * lift - .03);
  vector(out.thighR ??= [], -x, -1, -s * a);
  vector(out.shinR ??= [], -y, -1, -s * a * .8 - Math.max(0, -c) * lift - .03);
  vector(out.hips ??= [], .06 * run * amount, -s * .16 * amount, c * .075 * amount * (1 - run * .6));
  vector(out.spine ??= [], mix(-.02, .06, run) * amount, s * .10 * amount, -c * .05 * amount);
  vector(out.chest ??= [], -.03, s * .12 * amount, -c * .03 * amount);
  vector(out.head ??= [], 0, -s * .06 * amount, 0);
  vector(out.armL ??= [], mix(.46, .5, run), -1, -s * .42 * k);
  vector(out.foreL ??= [], .10, mix(-1, -.35, run), .28 + run * .9 - s * .40 * k);
  vector(out.armR ??= [], -mix(.46, .5, run), -1, s * .42 * k);
  vector(out.foreR ??= [], -.10, mix(-1, -.35, run), .28 + run * .9 + s * .40 * k);
  return out;
}

const V = new T.Vector3(), W = new T.Vector3(), Q = new T.Quaternion(), E = new T.Euler(), ZERO = [0, 0, 0];
/** Skeleton with solved poses and springy blending. */
export class Rig {
  constructor() {
    this.bones = REST.map((b) => { const o = new T.Bone(); o.name = b.name; return o; });
    REST.forEach((b, i) => { const p = PARENT[i] < 0 ? ZERO : REST[PARENT[i]].at; this.bones[i].position.set(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]); if (PARENT[i] >= 0) this.bones[PARENT[i]].add(this.bones[i]); });
    this.skeleton = new T.Skeleton(this.bones, REST.map((b) => new T.Matrix4().makeTranslation(-b.at[0], -b.at[1], -b.at[2])));
    this.now = {}; this.world = REST.map(() => new T.Quaternion()); this.place = REST.map(() => new T.Vector3());
    for (const n of LIMBS) this.now[n] = DIR[n].toArray();
    for (const n of TURNS) this.now[n] = [0, 0, 0];
    this.lift = 0;
  }
  /** Eases toward a pose. `rate` is how much of the way to go this frame. */
  blend(pose, rate = 1, arms = null, legs = null) {
    for (const n of LIMBS) { const to = (arms && (n.startsWith("arm") || n.startsWith("fore")) ? arms : legs && (n.startsWith("thigh") || n.startsWith("shin")) ? legs : pose)[n], v = this.now[n]; if (to) V.set(to[0], to[1], to[2]).normalize(); else V.copy(DIR[n]); v[0] += (V.x - v[0]) * rate; v[1] += (V.y - v[1]) * rate; v[2] += (V.z - v[2]) * rate; }
    for (const n of TURNS) { const to = (legs && n === "hips" ? legs : arms && n.startsWith("hand") ? arms : pose)[n] ?? ZERO, v = this.now[n]; for (let k = 0; k < 3; k++) v[k] += (to[k] - v[k]) * rate; }
    return this;
  }
  /** Writes bones and keeps the lowest toe on the ground. */
  solve(breath = 0) {
    for (let i = 0; i < REST.length; i++) {
      const n = REST[i].name, b = this.bones[i], up = PARENT[i] < 0 ? null : this.world[PARENT[i]], v = this.now[n];
      if (DIR[n]) { W.set(v[0], v[1], v[2]).normalize(); if (up) W.applyQuaternion(Q.copy(up).invert()); b.quaternion.setFromUnitVectors(DIR[n], W); }
      else b.quaternion.setFromEuler(E.set(v[0] + (n === "chest" ? breath * .022 : n === "head" ? -breath * .015 : 0), v[1], v[2]));
      this.world[i].copy(b.quaternion); if (up) this.world[i].premultiply(up);
      if (up) this.place[i].copy(b.position).applyQuaternion(up).add(this.place[PARENT[i]]); else this.place[i].set(0, 0, 0);
    }
    const low = Math.min(this.place[BONE.toeL].y, this.place[BONE.toeR].y), hips = this.bones[0];
    hips.position.y = REST[BONE.toeL].at[1] - low + this.lift;
    return this;
  }
}

/** Poses a skinned geometry once and returns plain positions and normals. */
export function freeze(g, pose) {
  const rig = new Rig(); rig.blend(pose, 1).solve(0); rig.bones[0].updateMatrixWorld(true); const m = rig.bones.map((b, i) => new T.Matrix4().multiplyMatrices(b.matrixWorld, rig.skeleton.boneInverses[i])), at = g.attributes, count = at.position.count, p = new Float32Array(count * 3), n = new Float32Array(count * 3), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < count; i++) { b.set(0, 0, 0); c.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = at.skinWeight.getComponent(i, k), q = m[at.skinIndex.getComponent(i, k)]; if (!w) continue; b.addScaledVector(a.fromBufferAttribute(at.position, i).applyMatrix4(q), w); c.addScaledVector(a.fromBufferAttribute(at.normal, i).transformDirection(q), w); } b.toArray(p, i * 3); c.normalize().toArray(n, i * 3); }
  return [p, n];
}

// ---- couture material ---------------------------------------------------------
const FINISH = {
  gown: { rough: .34, sheen: .8, clear: .35, iris: .85, weave: "satin", scale: 5, relief: .25 }, suit: { rough: .62, sheen: .6, clear: 0, iris: 0, weave: "wool", scale: 7, relief: .7 },
  cyber: { rough: .26, sheen: .2, clear: 1, iris: 1, weave: "leather", scale: 5, relief: .5, glow: .55 }, mini: { rough: .46, sheen: 1, clear: .1, iris: .35, weave: "jacquard", scale: 4, relief: .5 },
  booties: { rough: .3, sheen: .2, clear: .8, iris: .1 },
  cape: { rough: .42, sheen: 1, clear: .1, iris: .45, weave: "satin", scale: 5, relief: .3 }, wings: { rough: .08, sheen: 0, clear: 1, iris: 1, glass: .55, glow: .35 },
  hat: { rough: .75, sheen: .5, clear: 0, iris: 0, weave: "wool", scale: 9, relief: 1.2 }, tiara: { rough: .16, sheen: 0, clear: 1, iris: .5, metal: 1, glow: .12 }, pearls: { rough: .18, sheen: .6, clear: 1, iris: 1 },
  shades: { rough: .06, sheen: 0, clear: 1, iris: .8 }, heels: { rough: .22, sheen: .2, clear: 1, iris: .5 }, boots: { rough: .28, sheen: .2, clear: .9, iris: .25, weave: "leather", scale: 6, relief: .6 },
  studio: { rough: .72, sheen: .5, clear: 0, iris: 0, weave: "wool", scale: 8, relief: .5 }, suitbody: { rough: .5, sheen: .4, clear: 0, iris: 0 },
};
const clock = { value: 0 };
export const tickCouture = (t) => { clock.value = t; };
export function couture(kind, assets, high) {
  const f = FINISH[kind] ?? FINISH.studio;
  const m = new T.MeshStandardMaterial({ roughness: f.rough * (1 - .18 * f.clear), metalness: f.metal ?? 0, side: T.DoubleSide });
  m.forceSinglePass = true;
  if (f.glass) { m.transparent = true; m.opacity = f.glass; m.depthWrite = false; }
  const u = m.userData.u = {
    uFinish: { value: new T.Vector2(f.sheen, f.iris) }, uDye: { value: new T.Color("#efe6d8") }, uTrim: { value: new T.Color("#d8b36a") }, uRaw: { value: 0 }, uSparkle: { value: .4 }, uSwing: { value: new T.Vector3() }, uGlow: { value: f.glow ?? 0 }, uTime: clock,
    uWeave: { value: assets?.textures[f.weave + "_nor"] ?? null }, uRelief: { value: new T.Vector2(f.relief ?? 0, f.scale ?? 5) }, uFlash: { value: 0 },
  };
  const weave = !!u.uWeave.value;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 paint; varying vec4 vPaint; varying vec3 vRest, vRestN; uniform vec3 uSwing; uniform float uTime;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vPaint=vec4(paint.x/.85,paint.y,paint.z/.75,paint.w); vRest=position; vRestN=normal;
        float w=vPaint.z*vPaint.z; vec3 a=vec3(position.y*3.1+uTime*2.3,position.x*4.+uTime*1.7,position.z*3.3-uTime*2.);
        transformed+=w*(uSwing+vec3(sin(a.x+a.y),.25*sin(a.y),cos(a.x-a.z))*(.010+.035*length(uSwing)));`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec4 vPaint; varying vec3 vRest, vRestN; uniform vec3 uDye, uTrim; uniform float uRaw, uSparkle, uGlow, uTime, uFlash; uniform vec2 uRelief, uFinish; ${weave ? "uniform sampler2D uWeave;" : ""}
      vec3 cellHash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }`)
      .replace("#include <color_fragment>", `
        float trim=vPaint.y*(1.-uRaw), shade=clamp(vPaint.x,0.,1.25);
        vec3 cloth=mix(uDye,uTrim,trim)*mix(.42,1.,shade)*(.86+.14*shade);
        // Basting stitches show on a piece that has not met the sewing machine yet.
        if(uRaw>0.) {
          float dash=step(.5,fract(vRest.y*26.+vRest.x*26.))*(1.-smoothstep(.006,.012,abs(fract(atan(vRest.x,vRest.z)*1.2732)-.5)*.25));
          cloth=mix(cloth,vec3(.72,.16,.20),dash*uRaw*.8);
        }
        diffuseColor.rgb=cloth;
        ${f.glass ? "float rim=pow(1.-abs(normalize(vNormal).z),2.); diffuseColor.a=clamp(opacity*(.5+rim*1.5)+trim*.8,0.,1.);" : ""}`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,.22,trim*.8),.92,uRaw);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.85,trim*.8);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec3 an=abs(vRestN); vec2 wuv=an.z>an.x?vRest.xy:vRest.zy;
        ${weave ? "vec3 wn=texture2D(uWeave,wuv*uRelief.y).xyz*2.-1.; vec3 wt=normalize(cross(vec3(0.,1.,0.),normal)+1e-4), wb=cross(normal,wt); normal=normalize(normal+(wt*wn.x+wb*wn.y)*uRelief.x);" : ""}
        // Sequins: small tilted facets that fade before they can shimmer into noise.
        vec3 sp=vRest*150., cell=floor(sp), h=cellHash(cell+7.); float disc=smoothstep(.62,.46,length(fract(sp)-.5)); vec3 px=fwidth(sp); float fine=1.-smoothstep(.35,1.1,max(px.x,max(px.y,px.z)));
        float seq=vPaint.w*uSparkle*(1.-uRaw)*mix(.55,disc,fine); vec3 facet=normalize(normal+(h-.5)*1.15); normal=normalize(mix(normal,facet,seq*fine*.75));
        roughnessFactor=mix(roughnessFactor,.18,seq*.7); metalnessFactor=mix(metalnessFactor,.55,seq*.6);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float tw=pow(max(0.,sin(uTime*(1.2+h.x*2.6)+h.y*40.+dot(normalize(vViewPosition),facet)*22.)),24.)*step(.72,h.z);
        // Broad satin rim and a thin colour shift replace three extra physical lobes.
        float edge=1.-abs(dot(normal,normalize(vViewPosition)));
        vec3 silk=mix(uDye,vec3(1.),.35)*uFinish.x;
        vec3 film=.5+.5*cos(vec3(0.,2.1,4.2)+edge*8.+uTime*.7);
        totalEmissiveRadiance+=edge*edge*(silk*.35+film*uFinish.y*.33)*(1.-uRaw);
        totalEmissiveRadiance+=mix(uTrim,vec3(1.),.6)*tw*seq*mix(.35,1.6,fine)+uTrim*trim*uGlow+mix(uDye,vec3(1.),.4)*uFlash*(.25+.75*tw);`);
  };
  m.customProgramCacheKey = () => "starlight" + (high ? 1 : 0) + (weave ? 1 : 0) + (f.glass ? 1 : 0);
  return m;
}
const GOLD = "#e6bd6c", FIXED = { hat: ["#f1dfba", "#2b2230"], tiara: ["#ffe2a0", "#ffffff"], pearls: ["#fff6ee", GOLD], shades: ["#1b1622", GOLD], heels: ["#f4e4e4", GOLD], boots: ["#2a2230", GOLD], cape: ["#f3e8dd", GOLD], wings: ["#e9f6ff", "#ffffff"] };
/** Applies a garment's dye, stitch quality and prestige finish to its material. */
export function tint(m, kind, item = {}, mateDye = -1, prestige = 0) {
  const u = m.userData.u; if (!u) return m;
  const base = PIECES[kind]?.slot === "base", dye = base ? item.d ?? -1 : mateDye;
  if (base) {
    u.uDye.value.set(dye >= 0 ? DYES[dye].hex : "#e9dfd0"); u.uTrim.value.set(dye === 1 ? "#ffffff" : GOLD); if (kind === "cyber" && dye >= 0) u.uTrim.value.set(DYES[dye].mate);
    u.uRaw.value = item.q ? 0 : 1; u.uSparkle.value = item.q === 2 ? .85 + prestige * .15 : .35;
  } else {
    const [a, b] = FIXED[kind]; u.uDye.value.set(a); u.uTrim.value.set(b);
    if (dye >= 0) { if (kind === "wings" || kind === "cape") u.uDye.value.lerp(V2.set(DYES[dye].hex), kind === "cape" ? .85 : .5); else if (kind === "heels" || kind === "boots") u.uDye.value.lerp(V2.set(DYES[dye].hex), .55); else if (kind === "hat") u.uTrim.value.set(DYES[dye].hex); else if (kind === "tiara") u.uTrim.value.set(DYES[dye].mate); }
    u.uSparkle.value = .7 + prestige * .3;
  }
  return m;
}
const V2 = new T.Color();

// ---- bodies ---------------------------------------------------------------------
export const SKIN = { celine: [.93, .71, .60], sora: [.90, .69, .54], amara: [.42, .235, .155], ren: [.80, .575, .43] };
const HAIR = { celine: "#e0b878", sora: "#4d3569", amara: "#2c1a13", ren: "#22333a" };
const HIDE = { gown: ["thighs", "shins", "torso"], suit: ["thighs", "shins", "upperarms", "forearms", "torso"], cyber: ["thighs", "shins", "upperarms", "forearms", "shoulders", "torso"], mini: ["torso"], studio_a: ["thighs", "shins", "upperarms", "forearms", "torso", "shoulders"], studio_b: ["thighs", "shins", "upperarms", "forearms", "torso", "shoulders"] };
const BODY = ["shoulders", "upperarms", "forearms", "hands", "thighs", "shins", "feet", "bodice"];

/** A posable, dressable person. `stylist` wears studio clothes, otherwise a runway muse. */
export class Figure {
  constructor(who, { assets = null, high = true, stylist = null } = {}) {
    this.who = SKIN[who] ? who : "celine"; this.assets = assets?.figure ? assets : null; this.high = high; this.group = new T.Group(); this.group.name = stylist ? "stylist" : "muse";
    this.rig = new Rig(); this.group.add(this.rig.bones[0]); this.worn = {}; this.meshes = {}; this.swing = new T.Vector3(); this.last = null; this.hidden = "";
    this.skin = new T.MeshStandardMaterial({ roughness: .49 }); this.skin.color.setRGB(...SKIN[this.who], T.SRGBColorSpace);
    this.walk = stride(0);
    this.cache = Object.create(null);
    this.suit = couture("suitbody", null, high); this.suit.userData.u.uDye.value.set("#6f6480"); this.suit.userData.u.uSparkle.value = 0;
    if (this.assets) {
      const face = this.skin.clone(); face.color.set("#ffffff"); face.map = copyTexture(assets.textures[this.who + "_face"]); face.map.flipY = false;
      const scalp = { value: new T.Color(HAIR[this.who]).multiplyScalar(.45) };
      face.onBeforeCompile = shader => {
        shader.uniforms.uScalp = scalp;
        shader.uniforms.uSkin = { value: this.skin.color };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nattribute vec4 paint; varying float vScalp;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvScalp=paint.y;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying float vScalp; uniform vec3 uScalp, uSkin;")
          .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb=vMapUv.x<0.?uSkin:mix(diffuseColor.rgb,uScalp,vScalp);")
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif(vMapUv.y>.848) roughnessFactor=.06;");
      };
      face.customProgramCacheKey = () => "starlightface";
      const hair = new T.MeshStandardMaterial({ map: copyTexture(assets.textures[this.who + "_hair"]), roughness: .58, envMapIntensity: .6, side: T.DoubleSide, alphaTest: .32, alphaToCoverage: false }); hair.map.flipY = false;
      this.add("hair", assets.figure[this.who + "_hair"], hair);
      // One skinned draw. Change only the visible index ranges on wardrobe swaps.
      const head = assets.figure[this.who + "_head"];
      const pieces = [head, ...BODY.map(p => assets.figure["body_" + p])];
      const body = mergeGeometries(pieces, true);
      for (let i = head.attributes.position.count; i < body.attributes.uv.count; i++) body.attributes.uv.setXY(i, -1, 0);
      const indices = body.index.array.slice();
      this.parts = body.groups.map(({ start, count }) => indices.subarray(start, start + count));
      body.clearGroups();
      body.index.setUsage(T.DynamicDrawUsage);
      this.add("body", body, face);
    } else for (const [k, list] of Object.entries(standIn(this.who))) this.pin(k, list, k === "lining" ? this.suit : k === "hair" ? new T.MeshStandardMaterial({ color: HAIR[this.who], roughness: .4 }) : k === "eyes" ? new T.MeshStandardMaterial({ color: "#1b1420", roughness: .1 }) : k === "lips" ? new T.MeshStandardMaterial({ color: "#c2405a", roughness: .3 }) : this.skin);
    if (stylist) { this.wear(stylist.outfit, { q: 1, d: -1 }); this.wear("booties", {}); const u = this.worn[stylist.outfit].userData.u; u.uDye.value.set(stylist.accent ?? "#ff4f9a").lerp(new T.Color("#2a2030"), .18); u.uTrim.value.set("#fff0dc"); this.worn.booties.userData.u.uDye.value.set("#2a2230"); this.worn.booties.userData.u.uTrim.value.set(GOLD); this.rig.bones[BONE.head].scale.setScalar(1.22); this.group.scale.setScalar(.80); }
    this.body();
  }
  add(key, geometry, material) {
    this.drop(key); if (!geometry) return null;
    const m = new T.SkinnedMesh(geometry, material); m.name = key; m.bind(this.rig.skeleton, new T.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = material.transparent ? 2 : -3; this.group.add(m); this.meshes[key] = [m]; return m;
  }
  pin(key, parts, material) { // Generated parts ride single bones.
    this.drop(key); this.meshes[key] = parts.map(([bone, g]) => { const m = new T.Mesh(g, material), at = REST[BONE[bone]].at; m.position.set(-at[0], -at[1], -at[2]); m.castShadow = m.receiveShadow = true; m.name = key; this.rig.bones[BONE[bone]].add(m); return m; });
  }
  drop(key) { for (const m of this.meshes[key] ?? []) { m.removeFromParent(); m.geometry.dispose(); } delete this.meshes[key]; }
  body() {
    if (!this.assets) return;
    const outfit = this.worn.gown ? "gown" : this.worn.suit ? "suit" : this.worn.cyber ? "cyber" : this.worn.mini ? "mini" : this.worn.studio_a ? "studio_a" : this.worn.studio_b ? "studio_b" : "";
    const boots = !!(this.worn.boots || this.worn.booties);
    if (this.hidden === outfit && this.boots === boots) return;
    this.hidden = outfit; this.boots = boots;
    const body = this.meshes.body[0].geometry, hide = HIDE[outfit];
    let count = this.parts[0].length;
    for (let i = 0; i < BODY.length; i++) {
      const name = BODY[i], part = this.parts[i + 1];
      if (hide?.includes(name) || (name === "feet" && boots)) continue;
      if (name === "bodice" && outfit !== "gown" && outfit !== "mini") continue;
      body.index.array.set(part, count);
      count += part.length;
    }
    body.setDrawRange(0, count); body.index.needsUpdate = true;
    if (!outfit && !this.meshes.torso) this.add("torso", this.assets.figure.body_torso, this.suit);
    if (this.meshes.torso) this.meshes.torso[0].visible = !outfit;
  }
  /** Puts a garment on, or restyles it when only its dye or stitching changed. */
  wear(kind, item, dye = -1, prestige = 0) {
    let m = this.worn[kind];
    if (!m && this.cache[kind]) {
      m = this.worn[kind] = this.cache[kind];
      for (const mesh of this.meshes[kind]) mesh.visible = true;
    }
    if (!m) { m = this.worn[kind] = couture(kind.startsWith("studio") ? "studio" : kind, this.assets, this.high); if (this.assets) this.add(kind, this.assets.figure[kind], m); else this.pin(kind, garment(kind), m); if (m.transparent) for (const q of this.meshes[kind]) { q.castShadow = false; q.renderOrder = 2; } }
    if (PIECES[kind]) tint(m, kind, item, dye, prestige); return m;
  }
  strip(kind) { if (!this.worn[kind]) return; this.cache[kind] = this.worn[kind]; for (const mesh of this.meshes[kind]) mesh.visible = false; delete this.worn[kind]; }
  dress(look, prestige = 0) {
    const base = look.base?.k, dye = look.base?.d ?? -1;
    for (const k in this.worn) {
      if (PIECES[k] && k !== base && look[PIECES[k].slot] !== k) this.strip(k);
    }
    if (base) this.wear(base, look.base, dye, prestige);
    for (const slot of SLOTS) if (look[slot]) this.wear(look[slot], look, dye, prestige);
    this.body();
  }
  /** Cloth trails behind real movement, in the figure's own frame. */
  sway(dt, spin = 0) {
    const p = this.group.position; if (this.last && dt > 0) { V.copy(p).sub(this.last).divideScalar(dt).clampLength(0, 6).applyQuaternion(Q.copy(this.group.quaternion).invert()).multiplyScalar(-.045); V.x += clamp(-spin * .012, -.16, .16); this.swing.lerp(V, Math.min(1, dt * 7)); }
    (this.last ??= new T.Vector3()).copy(p); for (const key in this.worn) this.worn[key].userData.u.uSwing.value.copy(this.swing);
  }
  dispose() { this.rig.skeleton.dispose(); }
  flash(v) { for (const key in this.worn) this.worn[key].userData.u.uFlash.value = v; }
}

// ---- generated stand-ins: used offline, in Node and for the exported model ------
const geo = (g, y = 0, x = 0, z = 0, trim = 0, sway = 0, sparkle = 0) => { g = g.index ? g : g; g.translate(x, y, z); const n = g.attributes.position.count, a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) a.set([216, trim * 255, sway * 190, sparkle * 255], i * 4); g.setAttribute("paint", new T.BufferAttribute(a, 4, true)); return g; };
function lathe(profile, { squash = .74, folds = 0, waves = 10, segments = 72, z = 0, open = 0, trim = 0, sway = 0, sparkle = 0 } = {}) {
  const g = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), segments, open, TAU - open * 2), p = g.attributes.position, lo = profile.at(-1)[1], hi = profile[0][1];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = p.getZ(i), t = clamp((hi - y) / (hi - lo || 1), 0, 1), a = Math.atan2(x, q), k = 1 + folds * ease(t * 1.3) * (Math.sin(a * waves) + .5 * Math.sin(a * waves * 1.6 + 1)); p.setXYZ(i, x * k, y, q * k * mix(squash, 1, t * (folds ? 1 : 0)) + z); }
  g.computeVertexNormals(); const out = geo(g, 0, 0, 0, trim, 0, sparkle); if (sway) for (let i = 0; i < p.count; i++) out.attributes.paint.setZ(i, clamp((hi - p.getY(i)) / (hi - lo), 0, 1) * sway * .75); return out;
}
function limb(a, b, r0, r1, trim = 0) { const A = new T.Vector3(...REST[BONE[a]].at), B = new T.Vector3(...REST[BONE[b]].at), d = B.clone().sub(A), g = new T.CylinderGeometry(r1, r0, d.length(), 20, 4); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize())); const m = A.add(B).multiplyScalar(.5); const out = geo(g, m.y, m.x, m.z, trim), s = new T.SphereGeometry(r1, 16, 10); return mergeGeometries([out, geo(s, B.y, B.x, B.z, trim)]); }
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, trim = 0, sparkle = 0) => geo(new T.SphereGeometry(r, 24, 16).scale(sx, sy, sz), y, x, z, trim, 0, sparkle);
const both = (fn) => [fn("L", 1), fn("R", -1)];
const TORSO = [[.02, 1.90], [.10, 1.86], [.165, 1.80], [.158, 1.70], [.125, 1.56], [.118, 1.49], [.150, 1.36], [.168, 1.24], [.12, 1.13], [.02, 1.10]];
function standIn(who) {
  const H = [0, 2.10, .045], hair = [ball(.122, 0, H[1] + .028, H[2] - .022, 1, 1.02, 1.02), ball(.10, 0, H[1] - .03, H[2] - .062, 1.08, 1.1, .7)];
  if (who === "sora" || who === "amara") hair.push(ball(.055, 0, H[1] + .10, H[2] - .13), ball(.05, 0, H[1] - .12, H[2] - .16, .8, 2.6, .8)); else hair.push(ball(.10, 0, H[1] - .10, H[2] - .055, 1.15, .8, .65));
  return {
    skin: [["head", ball(.108, H[0], H[1], H[2], .90, 1.20, .98)], ["neck", geo(new T.CylinderGeometry(.040, .055, .18, 20), 1.94, 0, .015)], ["chest", lathe(TORSO.filter((p) => p[1] > 1.45))], ["hips", lathe(TORSO.filter((p) => p[1] < 1.5))],
      ...both((S) => ["arm" + S, limb("arm" + S, "fore" + S, .046, .036)]), ...both((S) => ["fore" + S, limb("fore" + S, "hand" + S, .035, .022)]), ...both((S, k) => ["hand" + S, ball(.034, k * .56, 1.395, .25, .8, 1.3, .6)]),
      ...both((S) => ["thigh" + S, limb("thigh" + S, "shin" + S, .082, .052)]), ...both((S) => ["shin" + S, limb("shin" + S, "foot" + S, .050, .028)]), ...both((S, k) => ["foot" + S, ball(.034, k * .212, .075, .055, 1, .9, 2.2)])],
    lining: [["chest", lathe(TORSO.filter((p) => p[1] > 1.45 && p[1] < 1.75).map(([r, y]) => [r + .008, y]))], ["hips", lathe(TORSO.filter((p) => p[1] < 1.5).map(([r, y]) => [r + .009, y - .006]))], ...both((S) => ["thigh" + S, geo(limb("thigh" + S, "shin" + S, .098, .064).scale(1, .42, 1), REST[BONE["thigh" + S]].at[1] * .58 + .012, 0, 0)])],
    hair: hair.map((g) => ["head", g]), eyes: both((S, k) => ["head", ball(.0125, k * .036, H[1] + .012, H[2] + .098, 1.2, .75, .5)]), lips: [["head", ball(.013, 0, H[1] - .055, H[2] + .101, 1.5, .55, .5)]],
  };
}
const feather = (len, wide) => { const s = new T.Shape(); s.moveTo(0, 0); s.bezierCurveTo(len * .3, wide, len * .8, wide * 1.1, len, wide * .2); s.bezierCurveTo(len * .8, -wide * .5, len * .3, -wide * .6, 0, 0); return new T.ExtrudeGeometry(s, { depth: .006, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 1, curveSegments: 10 }); };
export function garment(kind) {
  const bust = (sparkle = 0) => ["chest", lathe([[.158, 1.76], [.176, 1.70], [.142, 1.56], [.130, 1.47]], { sparkle })], waist = (trim = 1) => ["hips", lathe([[.136, 1.50], [.142, 1.475], [.142, 1.45], [.138, 1.43]], { trim })];
  const K = {
    gown: () => [bust(.9), waist(), ["hips", lathe([[.136, 1.47], [.19, 1.30], [.22, 1.05], [.27, .72], [.42, .30], [.60, .02]], { folds: .05, waves: 9, segments: 128, sway: 1, sparkle: .35 })], ["hips", lathe([[.60, .035], [.612, .02], [.60, .008]], { folds: .05, waves: 9, segments: 128, trim: 1 })]],
    suit: () => [["chest", lathe([[.07, 1.90], [.14, 1.88], [.215, 1.83], [.19, 1.70], [.155, 1.50]])], ["hips", lathe([[.155, 1.52], [.19, 1.36], [.225, 1.20]])], ...both((S) => ["arm" + S, limb("arm" + S, "fore" + S, .064, .052)]), ...both((S) => ["fore" + S, limb("fore" + S, "hand" + S, .052, .044)]), ...both((S) => ["thigh" + S, limb("thigh" + S, "shin" + S, .100, .078)]), ...both((S) => ["shin" + S, limb("shin" + S, "foot" + S, .078, .072)]), ...both((S, k) => ["chest", geo(new T.BoxGeometry(.055, .30, .012).rotateZ(k * -.30), 1.67, k * .055, .135, 1)])],
    cyber: () => [...[1.80, 1.72, 1.64, 1.56, 1.50].map((y, i) => ["chest", geo(new T.TorusGeometry(.150 - Math.abs(i - 1) * .008, .050, 14, 40).rotateX(Math.PI / 2).scale(1, 1, .8), y)]), ["neck", lathe([[.12, 2.00], [.095, 1.94], [.10, 1.86]], { squash: 1, trim: .5 })], ...both((S) => ["arm" + S, limb("arm" + S, "fore" + S, .078, .070)]), ...both((S) => ["fore" + S, limb("fore" + S, "hand" + S, .070, .052)]), ["hips", lathe([[.135, 1.48], [.20, 1.30], [.27, 1.05]], { folds: .06, waves: 12, sway: .7 })], waist()],
    mini: () => [bust(.35), waist(), ...[0, 1, 2, 3].map((i) => ["hips", lathe([[.14 + i * .035, 1.45 - i * .11], [.24 + i * .045, 1.29 - i * .11]], { folds: .05, waves: 16 + i * 3, segments: 128, sway: .8 })]), ...both((S, k) => ["arm" + S, ball(.088, k * .225, 1.77, .025)])],
    cape: () => [["chest", lathe([[.10, 1.89], [.20, 1.83], [.26, 1.50], [.34, .90], [.44, .12]], { folds: .05, waves: 11, segments: 100, open: .75, sway: .9, squash: .8, z: -.02 })]],
    wings: () => both((S, k) => ["chest", mergeGeometries([[58, .95, .22], [16, .85, .19], [-30, .62, .16]].map(([a, l, w]) => { const g = feather(l, w).rotateZ(a * Math.PI / 180).rotateY(.35).scale(k, 1, 1); if (k < 0 && g.index) g.index.array.reverse(); return geo(g.index ? g.toNonIndexed() : g, 1.70, k * .03, -.12, 0, .3, .8); }))]),
    hat: () => [["head", lathe([[.01, 2.27], [.09, 2.265], [.118, 2.22], [.122, 2.165], [.30, 2.14], [.36, 2.155]], { squash: 1, z: .04 })], ["head", lathe([[.124, 2.20], [.128, 2.185], [.126, 2.165]], { squash: 1, z: .04, trim: 1 })]],
    tiara: () => [["head", geo(new T.TorusGeometry(.112, .006, 8, 40, Math.PI * 1.1).rotateX(Math.PI / 2).rotateY(Math.PI * 1.05), 2.17, 0, .05, 1)], ...[-3, -2, -1, 0, 1, 2, 3].map((i) => ["head", geo(new T.OctahedronGeometry(.018 - Math.abs(i) * .0018).scale(.7, 1.8, .7), 2.205 + .012 * (3 - Math.abs(i)), Math.sin(i * .26) * .112, .05 + Math.cos(i * .26) * .108, 0, 0, 1)])],
    pearls: () => [["chest", mergeGeometries([0, 1, 2].flatMap((r) => Array.from({ length: 24 }, (_, i) => { const a = i / 24 * TAU; return geo(new T.SphereGeometry(.0105, 10, 8), 1.90 - r * .028 - Math.max(0, Math.cos(a)) * .018 * r, Math.sin(a) * (.058 + r * .017), .018 + Math.cos(a) * (.058 + r * .019)); })))]],
    shades: () => [...both((S, k) => ["head", ball(.030, k * .040, 2.112, .142, 1.15, .85, .28)]), ["head", geo(new T.BoxGeometry(.05, .006, .008), 2.118, 0, .15, 1)]],
    heels: () => both((S, k) => ["foot" + S, mergeGeometries([ball(.040, k * .212, .075, .060, 1, .8, 2.2), geo(new T.CylinderGeometry(.012, .006, .12, 12), .06, k * .206, -.03, 1)])]),
    boots: () => both((S) => ["shin" + S, limb("shin" + S, "foot" + S, .066, .044)]).concat(both((S, k) => ["foot" + S, mergeGeometries([ball(.046, k * .212, .080, .055, 1, .9, 2.1), geo(new T.CylinderGeometry(.022, .018, .12, 14), .06, k * .206, -.035, 1)])])),
    booties: () => K.boots(),
    studio_a: () => [["chest", lathe([[.055, 1.96], [.075, 1.88], [.19, 1.82], [.175, 1.70], [.142, 1.48]])], ["hips", lathe([[.142, 1.5], [.185, 1.28], [.12, 1.12]])], ...both((S) => ["arm" + S, limb("arm" + S, "fore" + S, .054, .044)]), ...both((S) => ["fore" + S, limb("fore" + S, "hand" + S, .044, .032)]), ...both((S) => ["thigh" + S, limb("thigh" + S, "shin" + S, .094, .064)]), ["hips", lathe([[.165, 1.45], [.21, 1.2], [.25, .92]], { trim: 1, sway: .4 })]],
  };
  return (K[kind] ?? K.studio_a)();
}

/** Mannequin in an iridescent satin gown before a golden arch. Plain meshes, ready for GLTFExporter. */
export function createAsset(accent = "#ff4f9a") {
  const root = new T.Group(); root.name = "Aurora Gown on Marble";
  const skin = new T.MeshPhysicalMaterial({ color: "#e9cbb8", roughness: .38, clearcoat: .5 }), satin = new T.MeshPhysicalMaterial({ color: accent, roughness: .28, sheen: 1, sheenRoughness: .3, sheenColor: "#ffffff", clearcoat: .5, iridescence: 1, iridescenceIOR: 1.4, side: T.DoubleSide }), gold = new T.MeshStandardMaterial({ color: "#e8bd66", roughness: .2, metalness: 1 }), marble = new T.MeshPhysicalMaterial({ color: "#f4efe9", roughness: .16, clearcoat: 1 }), hair = new T.MeshStandardMaterial({ color: "#3a2430", roughness: .4 }), glass = new T.MeshPhysicalMaterial({ color: "#dcecff", metalness: 1, roughness: .05 }), pearl = new T.MeshPhysicalMaterial({ color: "#fff6ee", roughness: .16, clearcoat: 1, iridescence: 1 });
  const rig = new Rig().blend(POSES.idle).solve(), doll = new T.Group(); doll.name = "mannequin"; doll.position.y = .20; doll.scale.setScalar(.92); root.add(doll); doll.add(rig.bones[0]); doll.updateMatrixWorld(true);
  const paths = [], bake = (list, material, name, trims) => { for (const [bone, g] of list) { const at = REST[BONE[bone]].at, trim = g.attributes.paint.getY(0) > .5; g.deleteAttribute("paint"); const m = new T.Mesh(g.translate(-at[0], -at[1], -at[2]).applyMatrix4(rig.bones[BONE[bone]].matrixWorld), trim && trims ? trims : material); m.name = name; paths.push(m); } };
  const body = standIn("sora"); bake(body.skin, skin, "mannequin body"); bake(body.hair, hair, "chignon"); bake(garment("gown"), satin, "satin gown", gold); bake(garment("tiara"), pearl, "tiara", gold); bake(garment("pearls"), pearl, "pearl collar"); bake(garment("heels"), gold, "heels");
  doll.remove(rig.bones[0]); doll.position.set(0, 0, 0); doll.scale.setScalar(1); doll.add(...paths);
  const add = (g, m, y, z = 0, name = "", x = 0) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); q.name = name; root.add(q); return q; };
  add(new T.CylinderGeometry(.98, 1.04, .12, 72), marble, .06, 0, "marble plinth"); add(new T.TorusGeometry(.985, .022, 12, 72).rotateX(Math.PI / 2), gold, .12, 0, "gold rim"); add(new T.CylinderGeometry(.74, .78, .08, 72), marble, .16, 0, "marble step"); add(new T.TorusGeometry(.75, .014, 10, 72).rotateX(Math.PI / 2), gold, .20, 0, "step rim");
  const arch = new T.Shape(); arch.moveTo(-.72, 0); arch.lineTo(-.72, 1.62); arch.absarc(0, 1.62, .72, Math.PI, 0, true); arch.lineTo(.72, 0); arch.closePath(); const hole = new T.Path(); hole.moveTo(-.64, .06); hole.lineTo(-.64, 1.62); hole.absarc(0, 1.62, .64, Math.PI, 0, true); hole.lineTo(.64, .06); hole.closePath(); arch.holes.push(hole);
  add(new T.ExtrudeGeometry(arch, { depth: .06, bevelEnabled: true, bevelSize: .018, bevelThickness: .018, bevelSegments: 3, curveSegments: 40 }), gold, .12, -.70, "mirror arch");
  const pane = new T.Shape(); pane.moveTo(-.65, .05); pane.lineTo(-.65, 1.62); pane.absarc(0, 1.62, .65, Math.PI, 0, true); pane.lineTo(.65, .05); pane.closePath(); add(new T.ShapeGeometry(pane, 40), glass, .12, -.68, "mirror glass");
  add(new T.OctahedronGeometry(.10, 0).scale(.75, 1.3, .5), pearl, 2.50, -.66, "keystone"); for (const k of [-1, 1]) for (let i = 0; i < 4; i++) { const a = .42 + i * .32; add(new T.SphereGeometry(.026, 16, 12), pearl, .12 + 1.62 + Math.sin(Math.PI / 2 - a) * .70, -.60, "arch bulb", k * Math.sin(a) * .70); }
  root.position.y = -.9; return root;
}
