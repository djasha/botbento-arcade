// Frame pipeline: HDR scene with MSAA, first-person layer, dual-filter bloom and
// one combined grade pass (tone curve, vignette, scope, damage, speed).
import * as THREE from "three";

const quad = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const curve = /* glsl */`
  // Fitted filmic curve with a neutral shoulder that keeps coral and teal saturated.
  vec3 film(vec3 x){ x=max(x,0.); vec3 a=x*(x*2.51+.03), b=x*(x*2.43+.59)+.14; return clamp(a/b,0.,1.); }`;

export function createPost({ renderer, camera, scenes, high, settings }) {
  if (typeof window === "undefined" || !renderer?.getContext) return null;
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: high ? 4 : 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const LEVELS = 4, chain = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(4, 4, half));
  const shader = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = shader(/* glsl */`uniform sampler2D t;uniform vec2 px;uniform float cut;varying vec2 vUv;
    vec3 s(vec2 o){return min(texture2D(t,vUv+o*px).rgb,vec3(24.));}
    void main(){vec3 c=s(vec2(0.))*.5+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125;
    if(cut>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(cut,cut*2.4,l);}gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
  const up = shader(/* glsl */`uniform sampler2D t;uniform vec2 px;varying vec2 vUv;
    vec3 s(float x,float y){return texture2D(t,vUv+vec2(x,y)*px).rgb;}
    void main(){vec3 c=(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*.166+(s(-.7,-.7)+s(.7,-.7)+s(-.7,.7)+s(.7,.7))*.084;gl_FragColor=vec4(c*.82,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  const u = { t: { value: null }, b: { value: null }, uBloom: { value: .5 }, uExposure: { value: .5 }, uAspect: { value: 1.6 }, uHurt: { value: 0 }, uLow: { value: 0 }, uScope: { value: 0 }, uSpeed: { value: 0 }, uFlash: { value: 0 }, uDead: { value: 0 }, uTime: { value: 0 }, uBoost: { value: 0 }, uAim: { value: 0 } };
  const grade = shader(/* glsl */`uniform sampler2D t,b;uniform float uBloom,uExposure,uAspect,uHurt,uLow,uScope,uSpeed,uFlash,uDead,uTime,uBoost,uAim;varying vec2 vUv;${curve}
    void main(){
      vec2 p=(vUv-.5)*vec2(uAspect,1.);float r=length(p),edge=smoothstep(.42,1.02,r);
      vec3 c;
      if(uSpeed>.01){vec2 d=(vUv-.5)*edge*uSpeed*.03;c=texture2D(t,vUv).rgb*.4+texture2D(t,vUv-d).rgb*.3+texture2D(t,vUv-d*2.).rgb*.3;}
      else c=texture2D(t,vUv).rgb;
      // The view through a real scope blurs outside the tube.
      float tube=.43,scope=uScope*smoothstep(tube-.004,tube+.004,r);
      if(uBloom>0.)c+=texture2D(b,vUv).rgb*uBloom;
      c*=uExposure;c=film(c);
      float l=dot(c,vec3(.2126,.7152,.0722));
      c*=mix(vec3(.93,.985,1.05),vec3(1.03,1.,.955),smoothstep(.05,.6,l));
      c=mix(vec3(l),c,1.045-uLow*.55-uDead*.7);
      c=c*c*(3.-2.*c)*.28+c*.72;
      c*=1.-edge*(.26+.12*uAim);
      c=mix(c,vec3(.62,.035,.02),edge*uHurt*.62);
      c+=vec3(.0,.16,.18)*uBoost*edge*.5;
      c=mix(c,vec3(1.,.97,.9),uFlash);
      if(uScope>.01){float ring=smoothstep(tube-.05,tube-.004,r);c*=mix(1.,.42,ring*uScope);c=mix(c,vec3(.004),scope);}
      // Half a step of noise hides banding in the sky. It stays below visible grain.
      float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
      gl_FragColor=vec4(pow(max(c,0.),vec3(1./2.2))+g/170.,1.);
    }`, u);
  const tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), grade), flat = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); tri.frustumCulled = false; flat.add(tri);
  const pass = (material, to) => { tri.material = material; renderer.setRenderTarget(to); renderer.render(flat, eye); };
  const size = new THREE.Vector2();
  function resize() {
    renderer.getDrawingBufferSize(size); target.setSize(Math.max(2, size.x), Math.max(2, size.y));
    let w = size.x, h = size.y; for (const c of chain) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); c.setSize(w, h); }
    u.uAspect.value = size.x / Math.max(1, size.y);
  }
  const before = { auto: renderer.autoClear, tone: renderer.toneMapping, info: renderer.info.autoReset };
  renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  function draw() {
    renderer.info.reset(); renderer.autoClear = false;
    renderer.setRenderTarget(target); renderer.clear();
    renderer.render(scenes.world, camera);
    if (scenes.hands.visible) { const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.clearDepth(); renderer.render(scenes.hands, scenes.handsCamera); renderer.shadowMap.autoUpdate = auto; }
    const o = draw.overlay;
    if (o) {
      const k = target.width / Math.max(1, renderer.domElement.clientWidth); target.viewport.set(o.x * k, target.height - (o.y + o.height) * k, o.width * k, o.height * k);
      if (o.back) { const view = target.viewport.clone(); target.viewport.set(0, 0, target.width, target.height); o.back.at.value.set((view.x + view.z / 2) / target.width, (view.y + view.w / 2) / target.height, target.width / target.height); pass(o.back.material, target); target.viewport.copy(view); }
      renderer.setRenderTarget(target); renderer.clearDepth(); renderer.render(o.scene, o.camera); target.viewport.set(0, 0, target.width, target.height);
    }
    const glow = settings.bloom !== false && high;
    if (glow) {
      down.uniforms.cut.value = 1.7;
      let from = target;
      for (const c of chain) { down.uniforms.t.value = from.texture; down.uniforms.px.value.set(1 / from.width, 1 / from.height); pass(down, c); down.uniforms.cut.value = 0; from = c; }
      for (let i = LEVELS - 1; i > 0; i--) { up.uniforms.t.value = chain[i].texture; up.uniforms.px.value.set(1.4 / chain[i].width, 1.4 / chain[i].height); pass(up, chain[i - 1]); }
    }
    u.t.value = target.texture; u.b.value = chain[0].texture; u.uBloom.value = glow ? .25 : 0;
    pass(grade, null);
  }
  resize();
  return Object.assign(draw, { uniforms: u, target, resize, overlay: null,
    dispose() { target.dispose(); chain.forEach(c => c.dispose()); down.dispose(); up.dispose(); grade.dispose(); tri.geometry.dispose(); renderer.autoClear = before.auto; renderer.toneMapping = before.tone; renderer.info.autoReset = before.info; } });
}
