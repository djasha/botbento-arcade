// HDR pipeline: multisampled half-float scene -> bloom -> grade with blast ripple and
// flash -> ACES output. Returns null without a live WebGL renderer.
import * as T from "three";
import { CRAFT_STYLES, createHdrFinish } from "../../pbr-craft.js";

const Grade = {
  uniforms: {
    tDiffuse: { value: null }, uFlash: { value: 0 }, uShock: { value: new T.Vector4(.5, .5, 0, 0) }, uAspect: { value: 1 }, uRush: { value: 0 }, uTime: { value: 0 },
  },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uFlash, uAspect, uRush, uTime; uniform vec4 uShock; varying vec2 vUv;
    void main(){
      vec2 uv=vUv, mid=(uv-.5)*vec2(uAspect,1.);
      // A pressure ring bends the picture as it leaves the blast.
      vec2 d=(uv-uShock.xy)*vec2(uAspect,1.); float r=length(d)+1e-4, offset=(r-uShock.z)/.055;
      // pow() is undefined for negative bases inside the shock front.
      float ring=exp(-offset*offset)*uShock.w;
      uv-=d/r*ring*.011/vec2(uAspect,1.);
      vec2 pull=(uv-.5)*(uRush*.012*dot(mid,mid)+ring*.004+.0012*dot(mid,mid));
      vec3 c=vec3(texture2D(tDiffuse,uv-pull).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv+pull).b);
      if(uRush>.01){ vec3 b=vec3(0.); float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<12;i++) b+=min(texture2D(tDiffuse,uv-(uv-vec2(.5,.45))*(float(i)+j)*.0030*uRush*smoothstep(.15,.8,length(mid))).rgb,vec3(6.)); c=mix(c,b/12.,smoothstep(.15,.6,length(mid))); }
      if (any(isnan(c)) || any(isinf(c))) c=vec3(1.);
      float l=dot(c,vec3(.2126,.7152,.0722));
      // Teal shadows, amber highlights, a little extra bite in the mids.
      c=mix(vec3(l),c,1.12); c*=mix(vec3(.90,.98,1.10),vec3(1.05,1.0,.93),smoothstep(.02,.55,l));
      c=.18*pow(max(c,0.)/.18,vec3(1.16));
      c+=vec3(1.,.72,.42)*uFlash;
      c*=1.-smoothstep(.45,1.15,length(mid*vec2(.82,1.05)))*.52;
      float grain=fract(sin(dot(gl_FragCoord.xy+mod(uTime,7.)*61.,vec2(12.9898,78.233)))*43758.5453)-.5;
      c*=1.+grain*.035;
      gl_FragColor=vec4(c,1.);
    }`,
};

export function createComposer(renderer, scene, camera, high, prepare) {
  const { bloom } = CRAFT_STYLES.gritty;
  // Only fire, lamps, sparks and the forge pass the threshold, never dusty concrete.
  return createHdrFinish(renderer, scene, camera, { high, ...bloom, strength: high ? .27 : .24, threshold: 1.15, ceiling: 6, scale: .65, prepare, grade: Grade });
}
