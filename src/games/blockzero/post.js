// Frame pipeline: HDR scene with MSAA, first-person layer, dual-filter bloom and
// one combined grade pass (tone curve, vignette, scope, damage, speed).
import * as THREE from "three";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";

// Select a single resolve. Explicit settings take precedence over the preset.
export function resolveAA(settings, high) {
  if (settings.aa === false) return "off";
  if (typeof settings.aa === "string" && settings.aa !== "auto") return settings.aa;
  if (["high","ultra"].includes(settings.graphics)) return "smaa";
  return high || (settings.graphics ?? "auto") === "auto" ? "msaa" : "off";
}

// How many samples the HDR scene target asks for. Auto and Medium take two, half
// the colour and depth storage of four, and lean on the sharpening in the grade.
// Whoever picks MSAA by name gets four. A driver may round the request up.
export function msaaSamples(settings, high, maxSamples) {
  if (resolveAA(settings, high) !== "msaa") return 0;
  return Math.min(settings.aa === "msaa" ? 4 : 2, maxSamples);
}

// How many half-size steps the glow walks down. High and Ultra keep four. Medium
// and Auto stop at three, and the last step back up is widened and lifted so the
// halo keeps the reach and strength of the longer chain.
export function bloomLevels(settings, high) {
  if (settings.bloom === false || !high) return 0;
  return settings.graphics === "high" || settings.graphics === "ultra" ? 4 : 3;
}

const dprCaps = { low: 1, medium: 1.25, auto: 1.35, high: 1.5, ultra: 2 };
const quad = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const curve = /* glsl */`
  // Fitted filmic curve with a neutral shoulder that keeps coral and teal saturated.
  vec3 film(vec3 x){ x=max(x,0.); vec3 a=x*(x*2.51+.03), b=x*(x*2.43+.59)+.14; return clamp(a/b,0.,1.); }`;

// Each vertex samples the same nine points on the disc. The full-screen
// triangle pays 27 reads per frame, independent of the size of the halo.
const sunQuad = /* glsl */`uniform sampler2D t;uniform vec4 uSunScreen;uniform float uAspect;varying vec2 vUv;varying float vSun;
  void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);vSun=0.;
    if(uSunScreen.w>0.){
      for(int i=0;i<9;i++){float n=float(i),a=n*2.4;vec2 o=vec2(cos(a)/uAspect,sin(a))*.0135*sqrt(n*.125);
        vSun+=smoothstep(.9,2.2,dot(textureLod(t,clamp(uSunScreen.xy+o,.002,.998),0.).rgb,vec3(.2126,.7152,.0722)));}
      vSun*=.1111;
    }}`;

export function createPost({ renderer, camera, scenes, high, settings, lighting, pacePreview = false }) {
  // Don't build a backlog of blurred lobby frames while the user is connecting.
  // Poll once, never block the UI. Matches and one-off stills draw normally.
  const gl = pacePreview ? renderer.getContext() : null;
  let previewFence = null;
  function releasePreview() {
    if (previewFence) gl.deleteSync(previewFence);
    previewFence = null;
  }
  if (typeof window === "undefined" || !renderer?.getContext) return null;
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const samples = () => msaaSamples(settings, high, renderer.capabilities?.maxSamples ?? 0);
  // Nothing reads the resolved depth, so the depth samples stay behind when the colour is resolved.
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: samples(), resolveDepthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  // The bloom chain only holds the steps in use. The soft backdrop of a menu borrows the first two.
  // `into` and `back` keep the sample spacing of each step down and up.
  const chain = [], into = [], back = [];
  const shader = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = shader(/* glsl */`uniform sampler2D t;uniform vec2 px;uniform float cut;varying vec2 vUv;
    vec3 s(vec2 o){return min(texture2D(t,vUv+o*px).rgb,vec3(24.));}
    void main(){vec3 c=s(vec2(0.))*.5+(s(vec2(1.,1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)))*.125;
    if(cut>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(cut,cut*2.4,l);}gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
  const up = shader(/* glsl */`uniform sampler2D t;uniform vec3 px;varying vec2 vUv; // px.z: strength
    vec3 s(float x,float y){return texture2D(t,vUv+vec2(x,y)*px.xy).rgb;}
    void main(){vec3 c=(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*.166+(s(-.7,-.7)+s(.7,-.7)+s(-.7,.7)+s(.7,.7))*.084;gl_FragColor=vec4(c*px.z,1.);}`, { t: { value: null }, px: { value: new THREE.Vector3() } }, { blending: THREE.AdditiveBlending, transparent: true });
  // Soft focus for scenery that stands behind a model.
  const soften = shader(/* glsl */`uniform sampler2D t;uniform vec2 px;varying vec2 vUv;
    vec3 s(float x,float y){return min(texture2D(t,vUv+vec2(x,y)*px).rgb,vec3(40.));}
    void main(){gl_FragColor=vec4((s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*.125+(s(-.7,-.7)+s(.7,-.7)+s(-.7,.7)+s(.7,.7))*.0833+s(0.,0.)*.1668,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
  const blur = (from, to, k) => { soften.uniforms.t.value = from.texture; soften.uniforms.px.value.set(k / from.width, k / from.height); pass(soften, to); };
  const u = { sharpness: { value: .3 }, t: { value: null }, b: { value: null }, uBloom: { value: .5 }, uExposure: { value: .5 }, uAspect: { value: 1.6 }, uHurt: { value: 0 }, uLow: { value: 0 }, uScope: { value: 0 }, uSpeed: { value: 0 }, uFlash: { value: 0 }, uDead: { value: 0 }, uTime: { value: 0 }, uFrom: { value: new THREE.Vector3() }, uSeed: { value: 0 }, uBoost: { value: 0 }, uAim: { value: 0 }, uSunScreen: { value: new THREE.Vector4() }, uNight: { value: 0 } };
  const grade = shader(/* glsl */`uniform sampler2D t,b;uniform float sharpness,uBloom,uExposure,uAspect,uHurt,uLow,uScope,uSpeed,uFlash,uDead,uTime,uBoost,uAim,uSeed,uNight;uniform vec3 uFrom;uniform vec4 uSunScreen;varying vec2 vUv;varying float vSun;${curve}
    float h2(vec2 p){return fract(sin(dot(p,vec2(41.31,289.17)))*43758.5453);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y);}
    void main(){
      vec2 p=(vUv-.5)*vec2(uAspect,1.);float r=length(p),edge=smoothstep(.42,1.02,r);
      vec3 c;
      if(uSpeed>.01&&edge>.01){
        vec2 d=(vUv-.5)*edge*uSpeed*.045;float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));c=vec3(0.);
        for(int i=0;i<8;i++)c+=texture2D(t,vUv-d*(float(i)+j)*.125).rgb;c*=.125;
      }
      else {
        c=texture2D(t,vUv).rgb;
        if(sharpness>0.){
          vec2 d=1./vec2(textureSize(t,0));
          vec3 n=texture2D(t,vUv+vec2(0.,d.y)).rgb;
          vec3 s=texture2D(t,vUv-vec2(0.,d.y)).rgb;
          vec3 e=texture2D(t,vUv+vec2(d.x,0.)).rgb;
          vec3 w=texture2D(t,vUv-vec2(d.x,0.)).rgb;
          vec3 lo=min(c,min(min(n,s),min(e,w))),hi=max(c,max(max(n,s),max(e,w)));
          vec3 gain=sqrt(max(lo,vec3(0.))/(hi+.015));
          gain*=1.+.45*(1.-smoothstep(.05,.7,hi.g));
          c=clamp(c+sharpness*gain*(c-.25*(n+s+e+w)),lo,hi);
        }
      }
      float tube=.43,scope=uScope*smoothstep(tube-.004,tube+.004,r);
      if(uBloom>0.)c+=texture2D(b,vUv).rgb*uBloom;
      if(uSunScreen.w>0.){
        vec2 q=(vUv-uSunScreen.xy)*vec2(uAspect,1.);float d=dot(q,q);
        float veil=.14+.86*smoothstep(.12,1.1,dot(c,vec3(.2126,.7152,.0722)));
        veil*=uSunScreen.z*uSunScreen.w*mix(.45,1.,smoothstep(.03,.22,r))*(1.-.4*uAim);
        c+=(vec3(1.,.60,.26)*exp(-d*4.2)*(.18+.14*vSun)+vec3(1.,.80,.50)*exp(-d*44.)*.5*vSun)*veil;
      }
      c*=uExposure;c=film(c);
      float l=dot(c,vec3(.2126,.7152,.0722));
      // Filmic split-toning: night gets cool teal shadows + warm highlights,
      // day gets warm golden highlights + cool slate shadows.
      vec3 shadowTone=mix(vec3(.90,.95,1.08),vec3(.92,.96,1.06),uNight);
      vec3 highTone=mix(vec3(1.04,1.0,.94),vec3(1.05,.99,.95),uNight);
      c*=mix(shadowTone,highTone,smoothstep(.05,.6,l));
      // Micro-contrast lift in midtones for filmic shadow depth.
      float microContrast=mix(.12,.16,uNight);
      c*=1.+microContrast*(l-smoothstep(.0,.52,l));
      c=mix(vec3(l),c,1.073-uLow*.55-uDead*.7);
      c=mix(c,c*c*(3.-2.*c),.35*smoothstep(.0,.16,l));
      c*=1.-edge*(.20+.12*uAim);
      if(uHurt>.01||uLow>.01){
        vec2 q=abs(vUv-.5)*2.;q*=q;q*=q;float rim=sqrt(sqrt(q.x+q.y)),toward=.5+.5*dot(normalize(vUv-.5+1e-4),uFrom.xy);
        float a=max(uHurt*.5*mix(1.,.25+.75*toward*toward,uFrom.z),uLow*.42);
        vec2 s=p*vec2(5.2,5.2)+uSeed;float n=vn(s)*.55+vn(s*2.3+7.)*.3+vn(s*5.7+3.)*.15;
        float m=rim+(n-.5)*.62-(1.2-.42*a),wet=smoothstep(0.,.05,m)*min(1.,a*1.6),body=smoothstep(0.,.3,m);
        c*=1.-.35*a*smoothstep(.55,1.15,rim);
        c=mix(c,mix(c*vec3(.62,.10,.08)+vec3(.05,.002,.001),vec3(.15,.006,.005),body),wet*.86);
        float glow=uHurt*smoothstep(.56,1.16,rim)*mix(.55,toward*toward*toward,uFrom.z);
        c=mix(c,vec3(.58,.016,.012),min(.78,glow));
      }
      c+=vec3(.0,.16,.18)*uBoost*edge*.5;
      c=mix(c,vec3(1.,.97,.9),uFlash);
      if(uScope>.01){float ring=smoothstep(tube-.05,tube-.004,r);c*=mix(1.,.42,ring*uScope);c=mix(c,vec3(.004),scope);}
      // Luma-weighted film grain: stronger in darks, animated per frame via uTime.
      float grainSeed=fract(sin(dot(gl_FragCoord.xy+uTime*1.618,vec2(12.9898,78.233)))*43758.5453)-.5;
      float grainWeight=.011*(1.+.6*(1.-smoothstep(.04,.35,l)));
      gl_FragColor=vec4(pow(max(c,0.),vec3(1./2.2))+grainSeed*(grainWeight+1./170.),1.);
    }`, u, { vertexShader: sunQuad });
  // A single triangle avoids the diagonal seam. Match the normal-free
  // geometry of SMAA and AO so the preparatory compile uses their exact keys.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0,0, 2,0, 0,2], 2));
  const tri = new THREE.Mesh(geometry, grade), flat = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); tri.frustumCulled = false; flat.add(tri);
  for (const o of [flat, tri, eye]) { o.updateMatrixWorld(true); o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; }
  const pass = (material, to) => { tri.material = material; renderer.setRenderTarget(to); renderer.render(flat, eye); };
  const ao = lighting?.ambientOcclusion(scenes.world,camera,target);
  const flash = scenes.world.getObjectByName?.("Muzzle flash");
  let smaa, resolved;
  let css = 0, tall = 0;
  /** Holds exactly `count` half-size steps: missing ones are made, spare ones are freed. */
  function hold(count) {
    while (chain.length > count) chain.pop().dispose();
    while (chain.length < count) {
      const from = chain[chain.length - 1] ?? target;
      chain.push(new THREE.WebGLRenderTarget(Math.max(2, from.width >> 1), Math.max(2, from.height >> 1), half));
    }
    space();
  }
  function space() {
    for (let i = 0; i < chain.length; i++) {
      const c = chain[i], from = chain[i - 1] ?? target, last = chain.length === 3 && i === 2, reach = last ? 1.8 : 1.4;
      (into[i] ??= new THREE.Vector2()).set(1 / from.width, 1 / from.height);
      (back[i] ??= new THREE.Vector3()).set(reach / c.width, reach / c.height, last ? 1.2 : .82);
    }
  }
  function configure() {
    hold(bloomLevels(settings, high));
    u.sharpness.value = settings.sharpness ?? .3;
    const count = samples();
    if (target.samples !== count) { target.dispose(); target.samples = count; }
    if (resolveAA(settings,high) === "smaa") {
      if (smaa) return;
      smaa = new SMAAPass();
      // The weights pass only samples .rg. Keep both half floats and the
      // original filtering at full resolution where RG16F is renderable.
      if (renderer.extensions?.has("EXT_color_buffer_float")) smaa._edgesRT.texture.format = THREE.RGFormat;
      smaa.clear = true;
      resolved = new THREE.WebGLRenderTarget(target.width,target.height,half);
      smaa.setSize(target.width,target.height);
    } else if (smaa) {
      smaa.dispose(); resolved.dispose(); smaa = resolved = null;
    }
  }
  // The first thrown grenade introduces an instanced depth program. Its
  // colour material is already in the theatre warm-up. Queue its shadow key
  // against the same lights, without fog as in Three's PCF pass.
  let projectileDepth, projectiles;
  function prepareDepth() {
    if (!flash?.parent || !renderer.shadowMap?.enabled) return;
    projectiles = flash.parent.children.filter(o => o.castShadow && o.isInstancedMesh && !o.customDepthMaterial);
    const projectile = projectiles[0];
    if (!projectile) return;
    const material = projectile.material, visible = flash.visible, fog = scenes.world.fog;
    projectileDepth = new THREE.MeshDepthMaterial({ side: THREE.BackSide });
    try {
      projectile.material = projectileDepth;
      flash.visible = true;
      scenes.world.fog = null;
      renderer.compile(projectile, camera, scenes.world);
      // Keep the four airborne meshes on their warmed instanced program.
      // Otherwise Three switches its shared depth material to instancing and
      // can link a new static shadow variant on the next cascade.
      for (const mesh of projectiles) mesh.customDepthMaterial = projectileDepth;
    } finally {
      projectile.material = material;
      flash.visible = visible;
      scenes.world.fog = fog;
    }
  }
  function releaseDepth() {
    if (!projectileDepth) return;
    for (const mesh of projectiles) {
      if (mesh.customDepthMaterial === projectileDepth) mesh.customDepthMaterial = undefined;
    }
    projectileDepth.dispose();
  }
  // The theatre queues world and hand programs during loading. Queue the
  // fullscreen passes first so its parallel compile also covers their links.
  // Three keys the output colour space by the bound render target.
  function prepare() {
    if (!scenes.handsCamera || !renderer.extensions?.has("KHR_parallel_shader_compile")) return;
    const previous = renderer.getRenderTarget(), materials = [];
    if (ao) materials.push(...ao.materials);
    if (chain.length) materials.push(down, up);
    if (smaa) materials.push(smaa._materialEdges, smaa._materialWeights, smaa._materialBlend);
    try {
      if (materials.length) {
        tri.material = materials;
        renderer.setRenderTarget(target);
        renderer.compile(flat, eye);
        prepareDepth();
      }
      tri.material = grade;
      renderer.setRenderTarget(null);
      renderer.compile(flat, eye);
    } finally {
      tri.material = grade;
      renderer.setRenderTarget(previous);
    }
  }
  // Three defers uniform and attribute discovery until the first bind, even
  // for linked programs. Reflect hidden rain and weapon effects while the
  // loading card is up. Never query an unfinished link or hold up a draw.
  let warming = false, pending = 0;
  function warmEffects() {
    if (!flash || !renderer.properties || typeof requestAnimationFrame !== "function") return;
    const jobs = new Set();
    function collect(mesh) {
      const programs = mesh?.material && renderer.properties.get(mesh.material).programs;
      if (programs) for (const program of programs.values()) jobs.add(program);
    }
    collect(scenes.world.getObjectByName("City rain"));
    flash.parent?.traverse(collect);
    function slice() {
      const limit = performance.now() + 4;
      for (const program of jobs) {
        if (!program.program) jobs.delete(program);
        else if (program.isReady()) {
          program.getUniforms();
          jobs.delete(program);
        }
        if (performance.now() >= limit) break;
      }
      pending = jobs.size ? requestAnimationFrame(slice) : 0;
    }
    if (jobs.size) pending = requestAnimationFrame(slice);
  }
  function setWarming(value) {
    if (pending) cancelAnimationFrame(pending);
    pending = 0;
    warming = value;
    if (value) warmEffects();
  }
  const size = new THREE.Vector2(), view = new THREE.Vector4();
  // Canvas and buffer sizes are read here only. Reading them while drawing makes the browser lay out the page again.
  function resize(width, height) {
    releasePreview();
    css = width ?? renderer.domElement?.clientWidth ?? 0; tall = height ?? renderer.domElement?.clientHeight ?? 0;
    renderer.getDrawingBufferSize(size);
    u.uAspect.value = size.x / Math.max(1, size.y);
    let w = Math.max(2, size.x), h = Math.max(2, size.y);
    // Every other target follows this one. The same pixels again leave them all alone.
    if (target.width === w && target.height === h) return;
    target.setSize(w, h);
    for (let i = 0; i < chain.length; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); chain[i].setSize(w, h); }
    space();
    ao?.resize(target.width,target.height);
    smaa?.setSize(target.width,target.height); resolved?.setSize(target.width,target.height);
  }
  const before = { auto: renderer.autoClear, tone: renderer.toneMapping, info: renderer.info.autoReset };
  renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  /** Projects the sun into the picture. All zero without one, behind the viewer, indoors and under a menu.
   *  It writes the fields itself: a call to `set` boxes its four numbers whenever it is not inlined. */
  function aim(glow) {
    const at = u.uSunScreen.value, sun = scenes.world.userData?.sunScatter, power = glow && sun && !draw.overlay ? sun.strength * sun.open : 0;
    if (power > .004) {
      const v = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements, { x, y, z } = sun.dir;
      const ahead = -(v[2] * x + v[6] * y + v[10] * z);
      if (ahead > .05) {
        const sx = p[0] * (v[0] * x + v[4] * y + v[8] * z) / ahead - p[8], sy = p[5] * (v[1] * x + v[5] * y + v[9] * z) / ahead - p[9];
        const past = Math.min(1, Math.max(0, (Math.max(Math.abs(sx), Math.abs(sy)) - 1) / .7)), seen = 1 - past * past * (3 - 2 * past);
        if (seen > 0) { at.x = sx * .5 + .5; at.y = sy * .5 + .5; at.z = seen; at.w = power; return; }
      }
    }
    at.x = at.y = at.z = at.w = 0;
  }
  function draw() {
    if (warming) return;
    if (previewFence) {
      if (draw.overlay?.soft && gl.clientWaitSync(previewFence, 0, 0) === gl.TIMEOUT_EXPIRED) return;
      releasePreview();
    }
    renderer.info.reset(); renderer.autoClear = false;
    renderer.setRenderTarget(ao?.source ?? target); renderer.clear();
    // A hidden flash has zero power. Keep its light slot during submission so
    // even late-arriving scenery uses the same program before and after a shot.
    const idle = flash && !flash.visible && flash.intensity === 0;
    if (idle) flash.visible = true;
    try { renderer.render(scenes.world, camera); }
    finally { if (idle) flash.visible = false; }
    ao?.render(renderer);
    if (scenes.hands.visible) {
      const shadows = renderer.shadowMap, auto = shadows.autoUpdate, pending = shadows.needsUpdate;
      shadows.autoUpdate = shadows.needsUpdate = false;
      try {
        renderer.clearDepth();
        renderer.render(scenes.hands, scenes.handsCamera);
      } finally {
        shadows.autoUpdate = auto;
        shadows.needsUpdate = pending;
      }
    }
    const o = draw.overlay, glow = bloomLevels(settings, high), steps = Math.max(glow, o?.soft ? 2 : 0);
    if (chain.length !== steps) hold(steps);
    if (o) {
      if (o.soft) { blur(target, chain[0], 1.5); blur(chain[0], chain[1], 2); blur(chain[1], chain[0], 1.5); blur(chain[0], target, 1.5); }
      const k = target.width / Math.max(1, css); target.viewport.set(o.x * k, target.height - (o.y + o.height) * k, o.width * k, o.height * k);
      if (o.back) { view.copy(target.viewport); target.viewport.set(0, 0, target.width, target.height); o.back.at.value.set((view.x + view.z / 2) / target.width, (view.y + view.w / 2) / target.height, target.width / target.height); pass(o.back.material, target); target.viewport.copy(view); }
      renderer.setRenderTarget(target); renderer.clearDepth(); renderer.render(o.scene, o.camera); target.viewport.set(0, 0, target.width, target.height);
    }
    if (glow) {
      down.uniforms.cut.value = 1.7;
      down.uniforms.t.value = target.texture;
      for (let i = 0; i < glow; i++) { down.uniforms.px.value = into[i]; pass(down, chain[i]); down.uniforms.cut.value = 0; down.uniforms.t.value = chain[i].texture; }
      for (let i = glow - 1; i > 0; i--) { up.uniforms.t.value = chain[i].texture; up.uniforms.px.value = back[i]; pass(up, chain[i - 1]); }
    }
    if (smaa) smaa.render(renderer,resolved,target);
    u.t.value = (resolved ?? target).texture; u.b.value = glow ? chain[0].texture : null;
    // Two writes of a constant. One write of either boxes the number on every frame.
    if (glow) u.uBloom.value = .19; else u.uBloom.value = 0;
    aim(glow);
    pass(grade, null);
    if (gl?.fenceSync && draw.overlay?.soft) previewFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }
  resize(); configure(); prepare();
  // Canvas size in CSS pixels as of the last resize, and the bloom steps held right now.
  Object.defineProperties(draw, { warming: { get: () => warming, set: setWarming }, width: { get: () => css }, height: { get: () => tall }, levels: { get: () => chain.length } });
  return Object.assign(draw, { uniforms: u, target, resize, configure, overlay: null,
    minFrameTime: 1/120,
    pixelRatio(scale,share) {
      const cap = dprCaps[settings.graphics] ?? dprCaps.auto;
      return scale * share * Math.min(window.devicePixelRatio || 1,cap);
    },
    dispose() { setWarming(false); releaseDepth(); releasePreview(); smaa?.dispose(); resolved?.dispose(); ao?.dispose(); target.dispose(); hold(0); down.dispose(); up.dispose(); soften.dispose(); grade.dispose(); tri.geometry.dispose(); renderer.autoClear = before.auto; renderer.toneMapping = before.tone; renderer.info.autoReset = before.info; } });
}
