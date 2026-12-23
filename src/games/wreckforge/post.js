// HDR pipeline: multisampled half-float scene -> bloom -> grade with blast ripple and
// flash -> ACES output. Returns null without a live WebGL renderer.
import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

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
      if(uRush>.01){ vec3 b=vec3(0.); float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<12;i++) b+=min(texture2D(tDiffuse,uv-(uv-vec2(.5,.45))*(float(i)+j)*.0042*uRush*smoothstep(.15,.8,length(mid))).rgb,vec3(6.)); c=mix(c,b/12.,smoothstep(.15,.6,length(mid))); }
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

export function createComposer(renderer, scene, camera, high) {
  if (!renderer?.getContext || typeof window === "undefined") return null;
  const size = renderer.getSize(new T.Vector2()), ratio = renderer.getPixelRatio();
  const target = new T.WebGLRenderTarget(Math.max(1, size.x * ratio), Math.max(1, size.y * ratio), { type: T.HalfFloatType, samples: high ? 2 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(ratio); composer.setSize(size.x, size.y);
  const bloom = new UnrealBloomPass(new T.Vector2(size.x, size.y), high ? .27 : .24, .6, 1.1), grade = new ShaderPass(Grade), render = new RenderPass(scene, camera), output = new OutputPass();
  // A single non-finite HDR sample from a blast can spread across every blur
  // mip. Limit energy before downsampling, while preserving the bright core.
  const highPass = bloom.materialHighPassFilter;
  highPass.fragmentShader = highPass.fragmentShader.replace("vec4 texel = texture2D( tDiffuse, vUv );", `
    vec4 texel = texture2D( tDiffuse, vUv );
    if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.);
    texel = clamp(texel, 0., 6.);`);
  for (const pass of [render, bloom, grade, output]) composer.addPass(pass);
  const u = grade.uniforms;
  u.uAspect.value = size.x / Math.max(1, size.y);
  bloom.setSize(size.x * ratio * .65, size.y * ratio * .65);
  const draw = () => composer.render();
  draw.uniforms = u;
  draw.resize = (w, h, dpr) => { composer.setPixelRatio(dpr); composer.setSize(w, h); bloom.setSize(w * dpr * .65, h * dpr * .65); u.uAspect.value = w / h; };
  draw.dispose = () => { bloom.dispose(); grade.dispose(); output.dispose(); composer.dispose(); target.dispose(); };
  return draw;
}
