// Frame pipeline: HDR scene with MSAA, first-person layer, dual-filter bloom and
// one combined grade pass (tone curve, vignette, scope, damage, speed).
import * as THREE from "three";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";

// Auto keeps the second resolve for explicit high-end presets. A manual
// override always wins, including on a phone with a low default preset.
export function resolveAA(settings, high) {
  if (settings.aa === false) return "off";
  if (typeof settings.aa === "string" && settings.aa !== "auto") return settings.aa;
  if (["high","ultra"].includes(settings.graphics)) return "smaa";
  return high ? "msaa" : "off";
}

const quad = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const curve = /* glsl */`
  // Fitted filmic curve with a neutral shoulder that keeps coral and teal saturated.
  vec3 film(vec3 x){ x=max(x,0.); vec3 a=x*(x*2.51+.03), b=x*(x*2.43+.59)+.14; return clamp(a/b,0.,1.); }`;

export function createPost({ renderer, camera, scenes, high, settings, lighting }) {
  if (typeof window === "undefined" || !renderer?.getContext) return null;
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  let constrained = false;
  const samples = () => {
    const automatic = (settings.graphics ?? "auto") === "auto" && (settings.aa === true || (settings.aa ?? "auto") === "auto");
    if (constrained && automatic || resolveAA(settings,high) === "off") return 0;
    return Math.min(4,renderer.capabilities.maxSamples);
  };
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: samples(), minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const LEVELS = 4, chain = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, half));
  const shader = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = shader(/* glsl */`uniform sampler2D t;uniform vec2 px;uniform float cut;varying vec2 vUv;
    vec3 s(vec2 o){return min(texture2D(t,vUv+o*px).rgb,vec3(24.));}
    void main(){vec3 c=s(vec2(0.))*.5+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125;
    if(cut>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(cut,cut*2.4,l);}gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
  const up = shader(/* glsl */`uniform sampler2D t;uniform vec2 px;varying vec2 vUv;
    vec3 s(float x,float y){return texture2D(t,vUv+vec2(x,y)*px).rgb;}
    void main(){vec3 c=(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*.166+(s(-.7,-.7)+s(.7,-.7)+s(-.7,.7)+s(.7,.7))*.084;gl_FragColor=vec4(c*.82,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  // Soft focus for scenery that stands behind a model.
  const soften = shader(/* glsl */`uniform sampler2D t;uniform vec2 px;varying vec2 vUv;
    vec3 s(float x,float y){return min(texture2D(t,vUv+vec2(x,y)*px).rgb,vec3(40.));}
    void main(){gl_FragColor=vec4((s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*.125+(s(-.7,-.7)+s(.7,-.7)+s(-.7,.7)+s(.7,.7))*.0833+s(0.,0.)*.1668,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
  const blur = (from, to, k) => { soften.uniforms.t.value = from.texture; soften.uniforms.px.value.set(k / from.width, k / from.height); pass(soften, to); };
  const u = { sharpness: { value: .3 }, t: { value: null }, b: { value: null }, uBloom: { value: .5 }, uExposure: { value: .5 }, uAspect: { value: 1.6 }, uHurt: { value: 0 }, uLow: { value: 0 }, uScope: { value: 0 }, uSpeed: { value: 0 }, uFlash: { value: 0 }, uDead: { value: 0 }, uTime: { value: 0 }, uFrom: { value: new THREE.Vector3() }, uSeed: { value: 0 }, uBoost: { value: 0 }, uAim: { value: 0 } };
  const grade = shader(/* glsl */`uniform sampler2D t,b;uniform float sharpness,uBloom,uExposure,uAspect,uHurt,uLow,uScope,uSpeed,uFlash,uDead,uTime,uBoost,uAim,uSeed;uniform vec3 uFrom;varying vec2 vUv;${curve}
    float h2(vec2 p){return fract(sin(dot(p,vec2(41.31,289.17)))*43758.5453);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y);}
    void main(){
      vec2 p=(vUv-.5)*vec2(uAspect,1.);float r=length(p),edge=smoothstep(.42,1.02,r);
      vec3 c;
      if(uSpeed>.01&&edge>.01){
        // Dithered taps along the way out give a smooth streak without copies of the image.
        vec2 d=(vUv-.5)*edge*uSpeed*.045;float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));c=vec3(0.);
        for(int i=0;i<8;i++)c+=texture2D(t,vUv-d*(float(i)+j)*.125).rgb;c*=.125;
      }
      else {
        c=texture2D(t,vUv).rgb;
        // Contrast-adaptive four-neighbour unsharp mask in linear HDR.
        // Clamp to the local envelope to keep railings and highlights clean.
        if(sharpness>0.){
          vec2 d=1./vec2(textureSize(t,0));
          vec3 n=texture2D(t,vUv+vec2(0.,d.y)).rgb;
          vec3 s=texture2D(t,vUv-vec2(0.,d.y)).rgb;
          vec3 e=texture2D(t,vUv+vec2(d.x,0.)).rgb;
          vec3 w=texture2D(t,vUv-vec2(d.x,0.)).rgb;
          vec3 lo=min(c,min(min(n,s),min(e,w))),hi=max(c,max(max(n,s),max(e,w)));
          vec3 gain=sqrt(max(lo,vec3(0.))/(hi+.015));
          c=clamp(c+sharpness*gain*(c-.25*(n+s+e+w)),lo,hi);
        }
      }
      // The view through a real scope blurs outside the tube.
      float tube=.43,scope=uScope*smoothstep(tube-.004,tube+.004,r);
      if(uBloom>0.)c+=texture2D(b,vUv).rgb*uBloom;
      c*=uExposure;c=film(c);
      float l=dot(c,vec3(.2126,.7152,.0722));
      c*=mix(vec3(.93,.985,1.05),vec3(1.03,1.,.955),smoothstep(.05,.6,l));
      c=mix(vec3(l),c,1.073-uLow*.55-uDead*.7);
      c=c*c*(3.-2.*c)*.28+c*.72;
      c*=1.-edge*(.20+.12*uAim);
      if(uHurt>.01||uLow>.01){
        // Drops and smears at the rim, heavier towards the shooter. The middle of the view stays clear.
        vec2 q=abs(vUv-.5)*2.;q*=q;q*=q;float rim=sqrt(sqrt(q.x+q.y)),toward=.5+.5*dot(normalize(vUv-.5+1e-4),uFrom.xy);
        float a=max(uHurt*mix(1.,.25+.75*toward*toward,uFrom.z),uLow*.42);
        vec2 s=p*vec2(5.2,5.2)+uSeed;float n=vn(s)*.55+vn(s*2.3+7.)*.3+vn(s*5.7+3.)*.15;
        float m=rim+(n-.5)*.62-(1.2-.42*a),wet=smoothstep(0.,.05,m)*min(1.,a*1.6),body=smoothstep(0.,.3,m);
        c*=1.-.35*a*smoothstep(.55,1.15,rim);
        c=mix(c,mix(c*vec3(.62,.10,.08)+vec3(.05,.002,.001),vec3(.15,.006,.005),body),wet*.86);
      }
      c+=vec3(.0,.16,.18)*uBoost*edge*.5;
      c=mix(c,vec3(1.,.97,.9),uFlash);
      if(uScope>.01){float ring=smoothstep(tube-.05,tube-.004,r);c*=mix(1.,.42,ring*uScope);c=mix(c,vec3(.004),scope);}
      // Half a step of noise hides banding in the sky. It stays below visible grain.
      float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
      gl_FragColor=vec4(pow(max(c,0.),vec3(1./2.2))+g/170.,1.);
    }`, u);
  const tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), grade), flat = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); tri.frustumCulled = false; flat.add(tri);
  const pass = (material, to) => { tri.material = material; renderer.setRenderTarget(to); renderer.render(flat, eye); };
  const ao = lighting?.ambientOcclusion(scenes.world,camera,target.samples);
  let smaa, resolved;
  function configure() {
    u.sharpness.value = settings.sharpness ?? .3;
    // N8AO reads the world from its own depth target. Both passes need MSAA.
    for (const rt of [target,ao?.source]) if (rt && rt.samples !== samples()) {
      rt.dispose(); rt.samples = samples();
    }
    if (resolveAA(settings,high) === "smaa") {
      if (smaa) return;
      smaa = new SMAAPass();
      smaa.clear = true;
      resolved = new THREE.WebGLRenderTarget(target.width,target.height,half);
      smaa.setSize(target.width,target.height);
    } else if (smaa) {
      smaa.dispose(); resolved.dispose(); smaa = resolved = null;
    }
  }
  const size = new THREE.Vector2();
  function resize() {
    renderer.getDrawingBufferSize(size); target.setSize(Math.max(2, size.x), Math.max(2, size.y));
    let w = size.x, h = size.y; for (const c of chain) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); c.setSize(w, h); }
    ao?.resize(target.width,target.height);
    smaa?.setSize(target.width,target.height); resolved?.setSize(target.width,target.height);
    u.uAspect.value = size.x / Math.max(1, size.y);
  }
  const before = { auto: renderer.autoClear, tone: renderer.toneMapping, info: renderer.info.autoReset };
  renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  function draw() {
    if (draw.warming) return;
    renderer.info.reset(); renderer.autoClear = false;
    renderer.setRenderTarget(ao?.source ?? target); renderer.clear();
    renderer.render(scenes.world, camera);
    ao?.render(renderer,target);
    if (scenes.hands.visible) { const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = high; renderer.clearDepth(); renderer.render(scenes.hands, scenes.handsCamera); renderer.shadowMap.autoUpdate = auto; }
    const o = draw.overlay;
    if (o) {
      if (o.soft) { blur(target, chain[0], 1.5); blur(chain[0], chain[1], 2); blur(chain[1], chain[0], 1.5); blur(chain[0], target, 1.5); }
      const k = target.width / Math.max(1, renderer.domElement.clientWidth); target.viewport.set(o.x * k, target.height - (o.y + o.height) * k, o.width * k, o.height * k);
      if (o.back) { const view = target.viewport.clone(); target.viewport.set(0, 0, target.width, target.height); o.back.at.value.set((view.x + view.z / 2) / target.width, (view.y + view.w / 2) / target.height, target.width / target.height); pass(o.back.material, target); target.viewport.copy(view); }
      renderer.setRenderTarget(target); renderer.clearDepth(); renderer.render(o.scene, o.camera); target.viewport.set(0, 0, target.width, target.height);
    }
    const glow = settings.bloom !== false && high && !(constrained && settings.graphics === "auto");
    if (glow) {
      down.uniforms.cut.value = 1.7;
      let from = target;
      for (const c of chain) { down.uniforms.t.value = from.texture; down.uniforms.px.value.set(1 / from.width, 1 / from.height); pass(down, c); down.uniforms.cut.value = 0; from = c; }
      for (let i = LEVELS - 1; i > 0; i--) { up.uniforms.t.value = chain[i].texture; up.uniforms.px.value.set(1.4 / chain[i].width, 1.4 / chain[i].height); pass(up, chain[i - 1]); }
    }
    if (smaa) smaa.render(renderer,resolved,target);
    u.t.value = (resolved ?? target).texture; u.b.value = chain[0].texture; u.uBloom.value = glow ? .19 : 0;
    pass(grade, null);
  }
  resize(); configure();
  return Object.assign(draw, { uniforms: u, target, resize, configure, overlay: null,
    minFrameTime: 1/50,
    pixelRatio(scale,share) {
      // Only the adaptive controller can lower scale. Respect explicit AA
      // and use separate thresholds to avoid reallocating near the boundary.
      if (scale <= .81 && !constrained || scale >= .95 && constrained) {
        constrained = !constrained; configure();
      }
      const cap = ["high","ultra"].includes(settings.graphics) ? 2 : settings.graphics === "low" ? 1 : 1.5;
      return scale * share * Math.min(window.devicePixelRatio || 1,cap);
    },
    lighten() { high = false; configure(); },
    dispose() { smaa?.dispose(); resolved?.dispose(); ao?.dispose(); target.dispose(); chain.forEach(c => c.dispose()); down.dispose(); up.dispose(); soften.dispose(); grade.dispose(); tri.geometry.dispose(); renderer.autoClear = before.auto; renderer.toneMapping = before.tone; renderer.info.autoReset = before.info; } });
}
