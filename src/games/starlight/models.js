// Stylists, runway muses, couture and the shop's own export model.
// One 21-bone skeleton carries every body, garment and hairstyle. Bones rest without
// rotation, so poses are written as limb directions and simple turns.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DYES, PIECES, SLOTS } from "./wardrobe.js";
import { rimLight } from "../../pbr-craft.js";
import { copyTexture } from "../../art.js";
import { garment, generated } from "./generated.js";

const clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;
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
// Weight on one leg: the hip pushes out, ribs and shoulders tilt back over it.
const contra = { hips: [-.02, .10, -.13], spine: [-.02, -.05, .08], chest: [-.06, -.08, .10], neck: [0, .02, -.03], thighL: [.24, -1, .16], shinL: [.10, -1, -.10], thighR: [-.02, -1, .0], shinR: [-.05, -1, -.02] };
export const POSES = {
  stand: { ...legs, ...hang },
  idle: { ...hang, ...contra, ...hipR, head: [-.08, -.12, -.05] },
  left: { ...contra, ...hipL, hips: [0, -.12, .12], spine: [0, .02, -.06], chest: [.02, .10, -.12], armR: [-1, .34, .10], foreR: [-1, .62, .12], handR: [0, 0, .3], head: [-.06, -.42, .06], thighR: [-.36, -1, .16], shinR: [-.18, -1, -.10], thighL: [-.02, -1, 0], shinL: [.05, -1, -.02] },
  up: { ...legs, hips: [-.05, 0, 0], spine: [-.05, 0, 0], chest: [-.10, 0, 0], armL: [.52, 1, .06], foreL: [.05, 1, .02], armR: [-.52, 1, .06], foreR: [-.05, 1, .02], clavL: [0, 0, .18], clavR: [0, 0, -.18], head: [-.20, 0, 0], thighL: [.03, -1, .16], shinL: [-.03, -1, -.06], thighR: [-.05, -1, -.04], shinR: [-.02, -1, -.12] },
  down: { hips: [.10, .20, 0], spine: [.10, 0, 0], chest: [.05, -.12, .04], thighL: [.30, -1, .62], shinL: [.02, -1, -.46], thighR: [-.16, -1, .22], shinR: [-.04, -1, -.62], armL: [.86, -.52, .10], foreL: [.92, -.30, .34], armR: [-.86, -.52, .10], foreR: [-.92, -.30, .34], head: [.16, -.10, 0] },
  pose: { ...contra, ...hipR, hips: [0, .26, -.17], spine: [-.04, 0, .09], chest: [-.11, -.12, .13], armL: [.82, .86, -.08], foreL: [-.86, .60, -.20], handL: [0, 0, .5], clavL: [0, 0, .16], head: [-.15, .30, -.12] },
  twirl: { ...legs, armL: [1, .16, .10], foreL: [.95, .42, .22], armR: [-1, .30, -.05], foreR: [-.6, .95, .05], chest: [-.08, 0, .05], head: [-.10, .20, 0], thighL: [.05, -1, .34], shinL: [-.12, -1, -.52], thighR: [-.02, -1, 0], shinR: [0, -1, -.02] },
  finale: { ...contra, ...hipL, hips: [0, -.18, .17], spine: [-.02, 0, -.09], chest: [-.11, .10, -.14], armR: [-.55, 1, .08], foreR: [-.30, 1, .12], clavR: [0, 0, -.2], handR: [0, 0, .2], head: [-.16, -.16, .10], thighR: [-.30, -1, .20], shinR: [-.10, -1, -.12], thighL: [0, -1, 0], shinL: [.04, -1, -.02] },
  // Studio work.
  carry: { ...legs, armL: [.42, -.90, .34], foreL: [-.20, .12, 1], armR: [-.42, -.90, .34], foreR: [.20, .12, 1], chest: [-.05, 0, 0] },
  sew: { ...legs, spine: [.12, 0, 0], chest: [.16, 0, 0], armL: [.34, -.92, .62], foreL: [-.12, -.24, 1], armR: [-.34, -.92, .62], foreR: [.12, -.24, 1], head: [.26, 0, 0] },
  reach: { ...legs, armL: [.38, -.12, 1], foreL: [-.02, .30, 1], armR: [-.38, -.12, 1], foreR: [.02, .30, 1], chest: [.04, 0, 0] },
  cheer: { ...legs, armL: [.62, .72, .24], foreL: [.10, 1, .10], armR: [-.62, .72, .24], foreR: [-.10, 1, .10], chest: [-.08, 0, 0], head: [-.12, 0, 0] },
  hold: { ...legs, armL: [.34, -1, .22], foreL: [-.62, .10, .70], armR: [-.34, -1, .22], foreR: [.62, .10, .70] },
  clap: { ...legs, armL: [.42, -.74, .60], foreL: [-.52, .52, .72], armR: [-.42, -.74, .60], foreR: [.52, .52, .72], head: [.02, 0, 0] },
};
// Seated guests. scripts/starlight/guests.py sits its figures down with the same numbers.
const LAP = { armL: [.40, -1, .34], foreL: [-.50, -.30, .90], armR: [-.40, -1, .34], foreR: [.50, -.30, .90] };
export const SEAT = {
  a: { hips: [-.04, 0, 0], chest: [.03, 0, 0], thighL: [.12, -.02, 1], shinL: [-.06, -1, -.10], thighR: [.40, .22, 1], shinR: [.16, -1, .40], ...LAP },
  b: { hips: [-.05, 0, 0], chest: [.04, 0, 0], thighL: [.24, -.03, 1], shinL: [.03, -1, -.16], thighR: [-.20, -.03, 1], shinR: [-.02, -1, .12], ...LAP },
};
export const APPLAUD = { armL: [.42, -.74, .60], foreL: [-.52, .52, .72], armR: [-.42, -.74, .60], foreR: [.52, .52, .72] };
export const FILM = { armR: [-.36, -.52, .80], foreR: [.16, .86, .60], armL: [.36, -.62, .74], foreL: [-.34, .70, .66], head: [.02, 0, 0] };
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
  vector(out.head ??= [], -.07 * (1 - run), -s * .06 * amount, 0);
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
  cyber: { rough: .24, sheen: .35, clear: 1, iris: .9, weave: "satin", scale: 6, relief: .3, glow: .10, metal: .28 }, mini: { rough: .46, sheen: 1, clear: .1, iris: .35, weave: "jacquard", scale: 4, relief: .5 },
  cape: { rough: .30, sheen: 1, clear: .1, iris: .42, weave: "satin", scale: 5, relief: .3, glass: .42 }, wings: { rough: .08, sheen: .25, clear: 1, iris: 1.5, glass: .62, glow: .30 },
  hat: { rough: .75, sheen: .5, clear: 0, iris: 0, weave: "wool", scale: 9, relief: 1.2 }, tiara: { rough: .16, sheen: 0, clear: 1, iris: .5, metal: 1, glow: .12 }, pearls: { rough: .18, sheen: .6, clear: 1, iris: 1 },
  shades: { rough: .06, sheen: 0, clear: 1, iris: .8 }, heels: { rough: .22, sheen: .2, clear: 1, iris: .5 }, boots: { rough: .28, sheen: .2, clear: .9, iris: .25, weave: "leather", scale: 6, relief: .6 },
  hair: { rough: .42, sheen: .55, clear: .2, iris: 0 }, studio: { rough: .72, sheen: .5, clear: 0, iris: 0, weave: "wool", scale: 8, relief: .5 }, suitbody: { rough: .5, sheen: .4, clear: 0, iris: 0 },
};
const clock = { value: 0 };
// Stylists' shoes ride in the outfit's draw, marked by full sequin paint, with their own leather finish.
const SHOES = `uniform vec3 uShoe, uShoeTrim;
#define SHOE step(.5,vPaint.w)
#define uDye mix(uDye,uShoe,SHOE)
#define uTrim mix(uTrim,uShoeTrim,SHOE)
`;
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
  const weave = !!u.uWeave.value, shod = kind === "studio";
  if (shod) { u.uShoe = { value: new T.Color("#2a2230") }; u.uShoeTrim = { value: new T.Color(GOLD) }; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 paint; varying vec4 vPaint; varying vec3 vRest, vRestN; uniform vec3 uSwing; uniform float uTime;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vPaint=vec4(paint.x/.85,paint.y,paint.z/.75,paint.w); vRest=position; vRestN=normal;
        float w=vPaint.z*vPaint.z; vec3 a=vec3(position.y*3.1+uTime*2.3,position.x*4.+uTime*1.7,position.z*3.3-uTime*2.);
        transformed+=w*(uSwing+vec3(sin(a.x+a.y),.25*sin(a.y),cos(a.x-a.z))*(.010+.035*length(uSwing)));`);
    if (f.glass) {
      // Sheer layers overlap on the train. Light the yarn once per vertex,
      // keeping the angle-sensitive transparency and sparkle on each fragment.
      s.vertexShader = "varying float vSoft;\n" + s.vertexShader.replace("#include <project_vertex>", `
        #include <project_vertex>
        vec3 back=normalize(mat3(viewMatrix)*vec3(5.,5.,-9.));
        float through=pow(max(0.,dot(normalize(mvPosition.xyz),back)),3.);
        vSoft=.45+.66*abs(dot(vNormal,normalize(vec3(-.35,.6,.75))))+through*(.3+.18*abs(dot(vNormal,back)));
      `);
      s.fragmentShader = `varying vec4 vPaint; varying vec3 vNormal, vRest, vViewPosition; varying float vSoft;
        uniform vec3 uDye,uTrim; uniform vec2 uFinish;
        uniform float opacity,uTime,uGlow,uFlash,uSparkle;
        void main(){
          float edge=1.-abs(dot(normalize(vNormal),normalize(vViewPosition))), rim=edge*edge, trim=vPaint.y;
          vec3 silk=mix(uDye,uTrim,trim)*mix(.42,1.,vPaint.x)*vSoft;
          vec3 film=.5+.5*cos(vec3(0.,2.1,4.2)+edge*8.+uTime*.7);
          vec3 cell=floor(vRest*140.);
          float glint=fract(dot(cell,vec3(.383,.617,.723))+uTime*.32);
          float star=smoothstep(.95,1.,glint)*vPaint.w*uSparkle;
          silk+=rim*(uFinish.x*.26+film*uFinish.y*.36)+uTrim*(trim*uGlow+star)+uFlash*.35;
          gl_FragColor=vec4(silk,clamp(opacity*(.5+rim*1.5)+trim*.8,0.,1.));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`;
      return;
    }
    // The show always has a key, a rim and a sky fill. Use a compact satin
    // lobe for the cloth, keeping the sequin facets, weave and iridescence.
    s.fragmentShader = s.fragmentShader.replace("vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;", `
      #if NUM_DIR_LIGHTS == 2 && NUM_HEMI_LIGHTS == 1
        vec3 eye=normalize(vViewPosition);
        vec3 light=getHemisphereLightIrradiance(hemisphereLights[0],normal)*RECIPROCAL_PI+.14;
        vec3 shine=vec3(0.);
        for(int i=0;i<2;i++){
          vec3 key=directionalLights[i].color*RECIPROCAL_PI;
          vec3 dir=directionalLights[i].direction;
          light+=key*max(dot(normal,dir),0.);
          float gloss=pow(max(dot(normal,normalize(eye+dir)),0.),mix(92.,7.,roughnessFactor));
          shine+=key*gloss;
        }
        vec3 outgoingLight=totalEmissiveRadiance+diffuseColor.rgb*light*(1.-.37*metalnessFactor)
          +shine*mix(vec3(.22*(1.-roughnessFactor)),diffuseColor.rgb,metalnessFactor);
      #else
        vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
      #endif
    `).replace("#include <common>", `#include <common>
      varying vec4 vPaint; varying vec3 vRest, vRestN; uniform vec3 uDye, uTrim; uniform float uRaw, uSparkle, uGlow, uTime, uFlash; uniform vec2 uRelief, uFinish; ${weave ? "uniform sampler2D uWeave;" : ""}
      ${shod ? SHOES : ""}
      vec3 cellHash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }`)
      .replace("#include <color_fragment>", `
        float trim=vPaint.y*(1.-uRaw), shade=clamp(vPaint.x,0.,1.25);
        vec3 cloth=mix(uDye,uTrim,trim)*mix(.42,1.,shade)*(.86+.14*shade);
        // Basting stitches show on a piece that has not met the sewing machine yet.
        if(uRaw>0.) {
          float dash=step(.5,fract(vRest.y*26.+vRest.x*26.))*(1.-smoothstep(.006,.012,abs(fract(atan(vRest.x,vRest.z)*1.2732)-.5)*.25));
          cloth=mix(cloth,vec3(.72,.16,.20),dash*uRaw*.8);
        }
        diffuseColor.rgb=cloth;`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
${shod ? "roughnessFactor=mix(roughnessFactor,.26,SHOE);\n" : ""}roughnessFactor=mix(mix(roughnessFactor,.22,trim*.8),.92,uRaw);`)
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.85,trim*.8);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec3 an=abs(vRestN); vec2 wuv=an.z>an.x?vRest.xy:vRest.zy;
        ${weave ? "vec3 wn=texture2D(uWeave,wuv*uRelief.y).xyz*2.-1.; vec3 wt=normalize(cross(vec3(0.,1.,0.),normal)+1e-4), wb=cross(normal,wt); normal=normalize(normal+(wt*wn.x+wb*wn.y)*uRelief.x" + (shod ? "*(1.-SHOE)" : "") + ");" : ""}
        // Sequins: small tilted facets that fade before they can shimmer into noise.
        vec3 sp=vRest*150., cell=floor(sp), h=cellHash(cell+7.); float disc=smoothstep(.62,.46,length(fract(sp)-.5)); vec3 px=fwidth(sp); float fine=1.-smoothstep(.35,1.1,max(px.x,max(px.y,px.z)));
        float seq=${shod ? "(1.-SHOE)*" : ""}vPaint.w*uSparkle*(1.-uRaw)*mix(.55,disc,fine); vec3 facet=normalize(normal+(h-.5)*1.15); normal=normalize(mix(normal,facet,seq*fine*.75));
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
  m.customProgramCacheKey = () => "starlight" + (high ? 1 : 0) + (weave ? 1 : 0) + (f.glass ? 1 : 0) + (shod ? "shod" : "");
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
    if (dye >= 0) { if (kind === "wings" || kind === "cape") u.uDye.value.lerp(V2.set(DYES[dye].hex), kind === "cape" ? .85 : .72); else if (kind === "heels" || kind === "boots") u.uDye.value.lerp(V2.set(DYES[dye].hex), .55); else if (kind === "hat") u.uTrim.value.set(DYES[dye].hex); else if (kind === "tiara") u.uTrim.value.set(DYES[dye].mate); }
    u.uSparkle.value = .7 + prestige * .3;
  }
  return m;
}
const V2 = new T.Color();
/** Bits of `worn`, in the order of SIGNATURES. The halo is drawn with the sparkles. */
export const SHEEN = 1, STARBURST = 2, VELVET = 4, HALO = 8;
/** Lays the collection's signature finishes over a tinted garment, or puts its own finish back.
 *  Uniforms only: the same shader and draw, so nothing compiles when one unlocks. */
export function signature(m, kind, item, worn = 0) {
  const u = m.userData.u, f = FINISH[kind]; if (!u || !f) return m;
  u.uFinish.value.set(f.sheen, f.iris); u.uGlow.value = f.glow ?? 0; if (f.glass) m.opacity = f.glass;
  if (worn & SHEEN && PIECES[kind].slot === "base" && item.q) {
    u.uTrim.value.set("#f2a184"); u.uSparkle.value = Math.max(u.uSparkle.value, .7) + .45; u.uFinish.value.y += .25; u.uGlow.value += .10;
  } else if (worn & STARBURST && kind === "tiara") {
    u.uDye.value.set("#f4f9ff"); u.uTrim.value.set("#ffffff"); u.uSparkle.value = 1.6; u.uFinish.value.y = 1.5; u.uGlow.value = .55;
  } else if (worn & VELVET && kind === "cape") {
    u.uDye.value.set("#6d1030"); u.uTrim.value.set("#f0c264"); u.uSparkle.value = 1.1; u.uFinish.value.set(.45, .08); u.uGlow.value = .18; m.opacity = 1.6;
  }
  return m;
}

// ---- bodies ---------------------------------------------------------------------
export const SKIN = { celine: [.93, .71, .60], sora: [.90, .69, .54], amara: [.42, .235, .155], ren: [.80, .575, .43] };
const HAIR = { celine: "#e0b878", sora: "#4d3569", amara: "#2c1a13", ren: "#22333a" };
const HIDE = { gown: ["thighs", "shins", "torso"], suit: ["thighs", "shins", "upperarms", "forearms", "torso"], cyber: ["upperarms", "forearms", "torso"], mini: ["torso"], studio_a: ["thighs", "shins", "upperarms", "forearms", "torso", "shoulders"], studio_b: ["thighs", "shins", "upperarms", "forearms", "torso", "shoulders"] };
const BODY = ["shoulders", "upperarms", "forearms", "hands", "thighs", "shins", "feet", "bodice"];

/** Joins shoes to an outfit and marks them for the studio finish. */
function shod(outfit, shoes) {
  const s = shoes.clone(), p = s.attributes.paint = s.attributes.paint.clone(); for (let i = 0; i < p.count; i++) p.setW(i, 1);
  const g = mergeGeometries([outfit, s]); g.boundingSphere = outfit.boundingSphere?.clone() ?? null; return g;
}
/** A posable, dressable person. `stylist` wears studio clothes, otherwise a runway muse. */
export class Figure {
  constructor(who, { assets = null, high = true, stylist = null, spot, detail } = {}) {
    this.spot = spot; this.detail = detail;
    this.who = SKIN[who] ? who : "celine"; this.assets = assets?.figure ? assets : null; this.high = high; this.group = new T.Group(); this.group.name = stylist ? "stylist" : "muse";
    this.rig = new Rig(); this.group.add(this.rig.bones[0]); this.worn = {}; this.meshes = {}; this.swing = new T.Vector3(); this.last = null; this.hidden = "";
    this.skin = new T.MeshStandardMaterial({ roughness: .49 }); this.skin.color.setRGB(...SKIN[this.who], T.SRGBColorSpace);
    this.walk = stride(0);
    this.cache = Object.create(null);
    this.suit = couture("suitbody", null, high); this.suit.userData.u.uDye.value.set("#6f6480"); this.suit.userData.u.uSparkle.value = 0;
    this.wardrobe = this.assets?.figure ?? generated(this.who);
    const face = this.skin.clone(), glow = `float skinEdge=1.-abs(dot(normal,normalize(vViewPosition)));
      totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.050,.040,.040)+vec3(.62,.36,.27)*skinEdge*skinEdge*skinEdge);`;
    // Light scatters through skin: warm edges, and shadows that never go flat black.
    const lit = (shader) => { shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + glow); };
    face.color.set("#ffffff");
    let hair;
    if (this.assets) {
      face.map = copyTexture(assets.textures[this.who + "_face"]); face.map.flipY = false;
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
        lit(shader);
      };
      face.customProgramCacheKey = () => "starlightface";
      hair = new T.MeshStandardMaterial({ map: copyTexture(assets.textures[this.who + "_hair"]), roughness: .58, envMapIntensity: .6, side: T.DoubleSide, alphaTest: .32, alphaToCoverage: false }); hair.map.flipY = false;
    } else {
      face.vertexColors = true; face.side = T.DoubleSide; face.onBeforeCompile = lit; face.customProgramCacheKey = () => "starlightdrawn";
      hair = couture("hair", null, high); hair.userData.u.uDye.value.set(HAIR[this.who]); hair.userData.u.uSparkle.value = 0; hair.userData.u.uTrim.value.set(GOLD);
    }
    this.add("hair", this.wardrobe[this.who + "_hair"], hair);
    // One skinned draw. Change only the visible index ranges on wardrobe swaps.
    const head = this.wardrobe[this.who + "_head"], body = mergeGeometries([head, ...BODY.map(p => this.wardrobe["body_" + p])], true);
    if (this.assets) for (let i = head.attributes.position.count; i < body.attributes.uv.count; i++) body.attributes.uv.setXY(i, -1, 0);
    const indices = body.index.array.slice();
    this.parts = body.groups.map(({ start, count }) => indices.subarray(start, start + count));
    body.clearGroups();
    body.index.setUsage(T.DynamicDrawUsage);
    this.add("body", body, face);
    if (stylist) { this.wear(stylist.outfit, { q: 1, d: -1 }); const u = this.worn[stylist.outfit].userData.u; u.uDye.value.set(stylist.accent ?? "#ff4f9a").lerp(new T.Color("#2a2030"), .18); u.uTrim.value.set("#fff0dc"); this.rig.bones[BONE.head].scale.setScalar(1.22); this.group.scale.setScalar(.80); }
    this.body();
  }
  add(key, geometry, material) {
    this.drop(key); if (!geometry) return null;
    if (!material.transparent && this.spot) {
      rimLight(material, { ...this.spot, strength: .84, power: 3.8, shadowed: false });
      const u = material.userData.u;
      // Portable figures lack the scanned cloth. Anchor the weave in the rest pose.
      if (u?.uRelief.value.x && !u.uWeave.value) this.detail(material, "cloth", {
        project: "position.xy + position.z * vec2(.42, .24)", scale: u.uRelief.value.y * .5,
        bump: u.uRelief.value.x * .52, cavity: .43, rough: .52,
      });
    }
    const m = new T.SkinnedMesh(geometry, material); m.name = key; m.bind(this.rig.skeleton, new T.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = material.transparent ? 2 : -3; this.group.add(m); this.meshes[key] = [m]; return m;
  }
  drop(key) { for (const m of this.meshes[key] ?? []) { m.removeFromParent(); m.geometry.dispose(); } delete this.meshes[key]; }
  body() {
    const outfit = this.worn.gown ? "gown" : this.worn.suit ? "suit" : this.worn.cyber ? "cyber" : this.worn.mini ? "mini" : this.worn.studio_a ? "studio_a" : this.worn.studio_b ? "studio_b" : "";
    const boots = !!(this.worn.boots || this.worn.studio_a || this.worn.studio_b);
    if (this.hidden === outfit && this.boots === boots) return;
    this.hidden = outfit; this.boots = boots;
    const body = this.meshes.body[0].geometry, hide = HIDE[outfit];
    let count = this.parts[0].length;
    for (let i = 0; i < BODY.length; i++) {
      const name = BODY[i], part = this.parts[i + 1];
      if (hide?.includes(name) || (name === "feet" && boots)) continue;
      if (name === "bodice" && !PIECES[outfit]) continue;
      body.index.array.set(part, count);
      count += part.length;
    }
    body.setDrawRange(0, count); body.index.needsUpdate = true;
    if (!outfit && !this.meshes.torso) this.add("torso", this.wardrobe.body_torso, this.suit);
    if (this.meshes.torso) this.meshes.torso[0].visible = !outfit;
  }
  /** Puts a garment on, or restyles it when only its dye or stitching changed. */
  wear(kind, item, dye = -1, prestige = 0, worn = 0) {
    let m = this.worn[kind];
    if (!m && this.cache[kind]) {
      m = this.worn[kind] = this.cache[kind];
      for (const mesh of this.meshes[kind]) mesh.visible = true;
    }
    if (!m) { m = this.worn[kind] = couture(kind.startsWith("studio") ? "studio" : kind, this.assets, this.high); const cut = (k) => this.assets ? this.wardrobe[k] : garment(k); this.add(kind, kind.startsWith("studio") ? shod(cut(kind), cut("booties")) : cut(kind), m); if (m.transparent) for (const q of this.meshes[kind]) { q.castShadow = false; q.renderOrder = 2; } }
    if (PIECES[kind]) signature(tint(m, kind, item, dye, prestige), kind, item, worn); return m;
  }
  strip(kind) { if (!this.worn[kind]) return; this.cache[kind] = this.worn[kind]; for (const mesh of this.meshes[kind]) mesh.visible = false; delete this.worn[kind]; }
  dress(look, prestige = 0, worn = 0) {
    const base = look.base?.k, dye = look.base?.d ?? -1;
    for (const k in this.worn) {
      if (PIECES[k] && k !== base && look[PIECES[k].slot] !== k) this.strip(k);
    }
    if (base) this.wear(base, look.base, dye, prestige, worn);
    for (const slot of SLOTS) if (look[slot]) this.wear(look[slot], look, dye, prestige, worn);
    this.body();
  }
  /** One eased revolution. Its angular velocity also drives the hem and train. */
  showcase(yaw, progress, seconds) {
    const k = progress, lift = Math.sin(k * Math.PI);
    this.group.rotation.y = yaw + 2 * Math.PI * k * k * (3 - 2 * k);
    this.group.scale.setScalar(1 + lift * .028);
    this.flash(.42 * lift);
    return 12 * Math.PI * k * (1 - k) / seconds;
  }
  /** Cloth trails behind real movement, in the figure's own frame. */
  sway(dt, spin = 0) {
    const p = this.group.position; if (this.last && dt > 0) { V.copy(p).sub(this.last).divideScalar(dt).clampLength(0, 6).applyQuaternion(Q.copy(this.group.quaternion).invert()).multiplyScalar(-.045); V.x += clamp(-spin * .012, -.16, .16); this.swing.lerp(V, Math.min(1, dt * 7)); }
    (this.last ??= new T.Vector3()).copy(p); for (const key in this.worn) this.worn[key].userData.u.uSwing.value.copy(this.swing);
  }
  dispose() { this.rig.skeleton.dispose(); }
  flash(v) { for (const key in this.worn) this.worn[key].userData.u.uFlash.value = v; }
}

// ---- the shop's exported model -----------------------------------------------------
/** Mannequin in an iridescent satin gown before a golden arch. Plain meshes, ready for GLTFExporter. */
export function createAsset(accent = "#ff4f9a") {
  const root = new T.Group(); root.name = "Aurora Gown on Marble";
  const skin = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, clearcoat: .3, side: T.DoubleSide }), satin = new T.MeshPhysicalMaterial({ color: accent, roughness: .28, sheen: 1, sheenRoughness: .3, sheenColor: "#ffffff", clearcoat: .5, iridescence: 1, iridescenceIOR: 1.4, side: T.DoubleSide }), gold = new T.MeshStandardMaterial({ color: "#e8bd66", roughness: .2, metalness: 1 }), marble = new T.MeshPhysicalMaterial({ color: "#f4efe9", roughness: .16, clearcoat: 1 }), hair = new T.MeshStandardMaterial({ color: "#3a2430", roughness: .4 }), glass = new T.MeshPhysicalMaterial({ color: "#dcecff", metalness: 1, roughness: .05 }), pearl = new T.MeshPhysicalMaterial({ color: "#fff6ee", roughness: .16, clearcoat: 1, iridescence: 1 });
  const doll = new T.Group(); doll.name = "mannequin"; doll.position.y = .20; doll.scale.setScalar(.92); root.add(doll);
  const paths = [], person = generated("sora"), pose = POSES.idle;
  // Freeze a skinned part in the pose, split by trim so gold and cloth keep their own materials.
  const bake = (g, material, name, trims) => {
    const [p, n] = freeze(g, pose), paint = g.attributes.paint, index = g.index.array, piles = [[], []];
    for (let i = 0; i < index.length; i += 3) piles[trims && paint.getY(index[i]) + paint.getY(index[i + 1]) + paint.getY(index[i + 2]) > 1.5 ? 1 : 0].push(index[i], index[i + 1], index[i + 2]);
    piles.forEach((pile, k) => {
      if (!pile.length) return; const seen = new Map(), at = [], nor = [], tint = [], ids = pile.map((v) => { if (!seen.has(v)) { seen.set(v, seen.size); at.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); nor.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]); if (material.vertexColors) tint.push(...[0, 1, 2].map((c) => Math.min(1, g.attributes.color.array[v * 3 + c]))); } return seen.get(v); });
      const q = new T.BufferGeometry(); q.setAttribute("position", new T.Float32BufferAttribute(at, 3)); q.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); if (tint.length) q.setAttribute("color", new T.Float32BufferAttribute(tint, 3)); q.setIndex(ids); const m = new T.Mesh(q, k ? trims : material); m.name = name; paths.push(m);
    });
  };
  bake(mergeGeometries(["sora_head", "body_shoulders", "body_upperarms"].map((k) => person[k])), skin, "mannequin body"); bake(person.sora_hair, hair, "ponytail", gold); bake(garment("gown"), satin, "satin gown", gold); bake(garment("tiara"), pearl, "tiara", gold); bake(garment("pearls"), pearl, "pearl choker", gold); bake(garment("heels"), gold, "heels");
  doll.add(...paths);
  const add = (g, m, y, z = 0, name = "", x = 0) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); q.name = name; root.add(q); return q; };
  add(new T.CylinderGeometry(.98, 1.04, .12, 72), marble, .06, 0, "marble plinth"); add(new T.TorusGeometry(.985, .022, 12, 72).rotateX(Math.PI / 2), gold, .12, 0, "gold rim"); add(new T.CylinderGeometry(.74, .78, .08, 72), marble, .16, 0, "marble step"); add(new T.TorusGeometry(.75, .014, 10, 72).rotateX(Math.PI / 2), gold, .20, 0, "step rim");
  const arch = new T.Shape(); arch.moveTo(-.72, 0); arch.lineTo(-.72, 1.62); arch.absarc(0, 1.62, .72, Math.PI, 0, true); arch.lineTo(.72, 0); arch.closePath(); const hole = new T.Path(); hole.moveTo(-.64, .06); hole.lineTo(-.64, 1.62); hole.absarc(0, 1.62, .64, Math.PI, 0, true); hole.lineTo(.64, .06); hole.closePath(); arch.holes.push(hole);
  add(new T.ExtrudeGeometry(arch, { depth: .06, bevelEnabled: true, bevelSize: .018, bevelThickness: .018, bevelSegments: 3, curveSegments: 40 }), gold, .12, -.70, "mirror arch");
  const pane = new T.Shape(); pane.moveTo(-.65, .05); pane.lineTo(-.65, 1.62); pane.absarc(0, 1.62, .65, Math.PI, 0, true); pane.lineTo(.65, .05); pane.closePath(); add(new T.ShapeGeometry(pane, 40), glass, .12, -.68, "mirror glass");
  add(new T.OctahedronGeometry(.10, 0).scale(.75, 1.3, .5), pearl, 2.50, -.66, "keystone"); for (const k of [-1, 1]) for (let i = 0; i < 4; i++) { const a = .42 + i * .32; add(new T.SphereGeometry(.026, 16, 12), pearl, .12 + 1.62 + Math.sin(Math.PI / 2 - a) * .70, -.60, "arch bulb", k * Math.sin(a) * .70); }
  root.position.y = -.9; return root;
}
