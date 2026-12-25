// The film finish: HDR scene, sun shafts through the dust, bloom, grade, ACES.
import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { CRAFT_STYLES, SCREEN, createHdrFinish } from "../../pbr-craft.js";

// Bright sky round the sun is cut out at half size, then drawn away from the
// sun in two passes, so cliffs and cars leave dark lanes in the light.
class Shafts extends Pass {
  constructor(steps) {
    super();
    this.needsSwap = false;
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.uniforms = { tFrom: { value: null }, uAt: { value: new THREE.Vector2(.5, .5) }, uAspect: { value: 1 }, uReach: { value: 1 } };
    this.power = 0;
    const make = fragmentShader => new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SCREEN, depthTest: false, depthWrite: false, fragmentShader: "varying vec2 vUv; uniform sampler2D tFrom; uniform vec2 uAt; uniform float uAspect, uReach; " + fragmentShader });
    this.keep = make("void main(){ vec3 c = min(texture2D(tFrom, vUv).rgb, vec3(5.)); vec2 d = (vUv-uAt)*vec2(uAspect, 1.); gl_FragColor = vec4(c*smoothstep(1.05, 2.3, dot(c, vec3(.3,.55,.15)))*exp(-dot(d,d)*4.)*smoothstep(uAt.y-.42, uAt.y-.16, vUv.y), 1.); }");
    this.pull = make(`void main(){ vec2 s = (uAt-vUv)*uReach/${steps}.; vec2 p = vUv + s*fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.0671,.00584)))); vec3 sum = vec3(0.); float w = 1., all = 0.;
      for (int i = 0; i < ${steps}; i++) { sum += texture2D(tFrom, clamp(p, .002, .998)).rgb*w; all += w; w *= .92; p += s; } gl_FragColor = vec4(sum/all, 1.); }`);
    this.quad = new FullScreenQuad(this.keep);
  }
  setSize(w, h) { for (const t of this.targets) t.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.uniforms.uAspect.value = w / h; }
  render(renderer, _, read) {
    if (this.power < .01) return;
    for (const [material, from, to, reach] of [[this.keep, read, this.targets[0], 0], [this.pull, this.targets[0], this.targets[1], .28], [this.pull, this.targets[1], this.targets[0], .80]]) {
      this.uniforms.tFrom.value = from.texture; this.uniforms.uReach.value = reach;
      this.quad.material = material;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    }
  }
  dispose() { for (const t of this.targets) t.dispose(); this.keep.dispose(); this.pull.dispose(); this.quad.dispose(); }
}

const Grade = {
  uniforms: { tDiffuse: { value: null }, tShafts: { value: null }, uShafts: { value: 0 }, uRush: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: SCREEN,
  fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D tDiffuse, tShafts; uniform float uShafts, uRush, uTime, uFlash, uAspect;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec2 d = vUv-.5; float r = dot(d*vec2(min(uAspect,1.6)/1.3,1.), d*vec2(min(uAspect,1.6)/1.3,1.)); vec3 c;
      if (uRush > .01) { float reach = uRush*r*.055, j = hash(vUv*937.+fract(uTime)), split = uRush*r*.005; c = vec3(0.);
        for (int i = 0; i < 9; i++) { vec2 p = vUv-d*reach*(float(i)+j)/9.; c += vec3(texture2D(tDiffuse, p-d*split).r, texture2D(tDiffuse, p).g, texture2D(tDiffuse, p+d*split).b); } c /= 9.; }
      else c = texture2D(tDiffuse, vUv).rgb;
      c += texture2D(tShafts, vUv).rgb*uShafts + vec3(1.,.58,.28)*uFlash*.10;
      // Contrast turns about middle grey, so the flames keep their colour.
      c = .18*pow(max(c, 0.)/.18, vec3(1.12)); float l = dot(c, vec3(.2126,.7152,.0722));
      c *= mix(vec3(.84,1.0,1.16), vec3(1.05,1.,.93), smoothstep(.012,.34,l)); c = mix(vec3(l), c, 1.13);
      c *= 1.-smoothstep(.10,.64,r)*(.44+.16*uRush); c += (hash(vUv*vec2(1931.,1277.)+fract(uTime*7.))-.5)*.010*(l+.05);
      gl_FragColor = vec4(max(c, 0.), 1.); }`,
};

export function createFinish(renderer, scene, camera, { high = true, prepare } = {}) {
  if (!renderer?.isWebGLRenderer) return null;
  const shafts = new Shafts(high ? 14 : 9), { bloom } = CRAFT_STYLES.gritty;
  const draw = createHdrFinish(renderer, scene, camera, { high, ...bloom, strength: high ? .34 : .27, threshold: 1.35, ceiling: 4.5, scale: .6, prepare, before: [shafts], grade: Grade });
  if (!draw) return null;
  draw.uniforms.tShafts.value = shafts.targets[0].texture;
  draw.set = ({ at, shaft, rush, time, flash }) => {
    shafts.uniforms.uAt.value.copy(at);
    shafts.power = draw.uniforms.uShafts.value = shaft;
    draw.uniforms.uRush.value = rush; draw.uniforms.uTime.value = time % 64; draw.uniforms.uFlash.value = flash;
  };
  return draw;
}
