// HDR finish: MSAA scene -> bloom -> sun shafts -> film grade -> ACES output.
// Returns null without a live WebGL renderer, and the stage draws directly.
import * as THREE from "three";
import { CRAFT_STYLES, createHdrFinish } from "../../pbr-craft.js";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

const flat = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

// Keeps the bright sky near the sun, then smears it away from the sun twice.
class ShaftPass extends Pass {
  constructor(steps) {
    super();
    this.needsSwap = false;
    const options = { type: THREE.HalfFloatType, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(2, 2, options);
    this.b = new THREE.WebGLRenderTarget(2, 2, options);
    this.sun = new THREE.Vector2(.5, .5);
    this.power = 0;
    this.mask = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uSun: { value: this.sun }, uAspect: { value: 1 } }, vertexShader: flat, depthTest: false, depthWrite: false,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uAspect;
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(.3,.55,.15)); vec2 d = (vUv-uSun)*vec2(uAspect,1.);
          gl_FragColor = vec4(min(c, vec3(5.))*smoothstep(.95,2.1,l)*exp(-dot(d,d)*4.5), 1.); }`,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uSun: { value: this.sun }, uReach: { value: 1 } }, vertexShader: flat, depthTest: false, depthWrite: false,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uReach;
        void main(){ vec2 stepv = (uSun-vUv)*uReach/${steps}.; float j = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715)))); vec3 sum = vec3(0.); float w = 1., total = 0.; vec2 p = vUv + stepv*j;
          for (int i = 0; i < ${steps}; i++){ sum += texture2D(tDiffuse, clamp(p, .001, .999)).rgb*w; total += w; w *= .93; p += stepv; } gl_FragColor = vec4(sum/total, 1.); }`,
    });
    this.quad = new FullScreenQuad(this.mask);
  }
  setSize(w, h) {
    this.a.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.b.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.mask.uniforms.uAspect.value = w / h;
  }
  run(renderer, material, input, target) {
    material.uniforms.tDiffuse.value = input;
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }
  render(renderer, write, read) {
    if (this.power < .01) return;
    this.run(renderer, this.mask, read.texture, this.a);
    this.blur.uniforms.uReach.value = .30;
    this.run(renderer, this.blur, this.a.texture, this.b);
    this.blur.uniforms.uReach.value = .82;
    this.run(renderer, this.blur, this.b.texture, this.a);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.mask.dispose(); this.blur.dispose(); this.quad.dispose(); }
}

const Grade = {
  uniforms: { tDiffuse: { value: null }, tShafts: { value: null }, uShafts: { value: 0 }, uRush: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: flat,
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tDiffuse, tShafts; uniform float uShafts, uRush, uTime, uFlash, uAspect;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 d = vUv-.5; float r2 = dot(d*vec2(min(uAspect,1.6)/1.3,1.), d*vec2(min(uAspect,1.6)/1.3,1.));
      vec3 c;
      if (uRush > .01) {
        // Speed smears the edges of the frame and splits the lens a little.
        float reach = uRush*r2*.052, j = hash(vUv*937.+fract(uTime)); c = vec3(0.);
        for (int i = 0; i < 9; i++) { float t = (float(i)+j)/9.; vec2 p = vUv - d*reach*t; float ca = uRush*r2*.0055; c += vec3(texture2D(tDiffuse, p-d*ca).r, texture2D(tDiffuse, p).g, texture2D(tDiffuse, p+d*ca).b); }
        c /= 9.;
      } else c = texture2D(tDiffuse, vUv).rgb;
      c += texture2D(tShafts, vUv).rgb*uShafts;
      c += vec3(1.,.62,.32)*uFlash*.12;
      // Contrast about middle grey in log space keeps highlights intact.
      c = max(c, 0.);
      c = .18*pow(c/.18, vec3(1.13));
      float l = dot(c, vec3(.2126,.7152,.0722));
      vec3 cool = vec3(.88,.99,1.13), warm = vec3(1.04,1.0,.94);
      c *= mix(cool, warm, smoothstep(.015,.36,l));
      c = mix(vec3(l), c, 1.10);
      c *= 1. - smoothstep(.10,.62,r2)*(.46+.16*uRush);
      c += (hash(vUv*vec2(1931.,1277.)+fract(uTime*7.))-.5)*.010*(l+.05);
      gl_FragColor = vec4(max(c, 0.), 1.);
    }`,
};

export function createIronroadComposer(renderer, scene, camera, high = true) {
  const shafts = renderer?.isWebGLRenderer ? new ShaftPass(high ? 14 : 9) : null, { bloom } = CRAFT_STYLES.gritty;
  // Flames, lamps, sparks and the sun pass the threshold. Sunlit paint does not.
  const draw = createHdrFinish(renderer, scene, camera, { high, ...bloom, strength: high ? bloom.strength : .25, ceiling: 5, scale: .65, before: [shafts], grade: Grade });
  if (!draw) return null;
  const { uniforms } = draw;
  uniforms.tShafts.value = shafts.a.texture;
  draw.set = ({ sun, shaft, rush, time, flash }) => {
    shafts.sun.copy(sun);
    shafts.power = uniforms.uShafts.value = shaft;
    uniforms.uRush.value = rush;
    uniforms.uTime.value = time % 64;
    uniforms.uFlash.value = flash;
  };
  return draw;
}
