import * as T from "three";
import { SCREEN } from "../../pbr-craft.js";

// Each split view gets a depth buffer of its own. Only the miniatures pass
// through the lens. Text and controls stay sharp at the original resolution.
const fragmentShader = /* glsl */ `
varying vec2 vUv;
uniform sampler2D frame, depthMap;
uniform vec2 pixel, clipPair, action;
uniform float time, speed, night, kick;
uniform int taps;
// Both inputs are single-level targets. Reading level zero directly avoids
// computing coordinate derivatives at every tap of the lens.
float metres(vec2 uv) {
  float z = textureLod(depthMap,uv,0.).r;
  return clipPair.x / max(0.00001, 1.0 - z * clipPair.y);
}
float luma(vec3 x){return dot(x,vec3(.2126,.7152,.0722));}
void main() {
  vec2 uv = vUv, off = uv - vec2(.5,.53);
  float r = dot(off, off);
  float z = metres(uv);
  vec3 original = textureLod(frame,uv,0.).rgb;
  vec3 colour = original, glow = vec3(0.);
  float weight = 1.;
  // Keep the entire route to the next jump in focus, soften the back wall
  // and very close prop edges. The CoC is expressed in screen heights.
  float farBlur = smoothstep(13.,68., z);
  float closeBlur = 1.0-smoothstep(1.7,3.8,z);
  float blur = .00053 + farBlur*.0047 + closeBlur*.0025;
  float edge = smoothstep(.032,.38,r);
  vec2 aspect = vec2(pixel.x / pixel.y,1.);
  vec2 drive = off * speed * edge * .041;
  float depthWindow=max(.7,.19*z);
  float horizon=clamp(.17/z,.002,.029);
  float blocked=0.;
  // Fixed disk samples avoid the swimming speckle of a rotating kernel.
  vec2 a=vec2(1.,0.);
  #ifdef RICH
  // Only the glow turns from pixel to pixel: a lamp then melts into one soft
  // pool instead of a ring of copies. Fewer samples would show as dots.
  float turn=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  mat2 spin=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
  vec2 wide=aspect*.021;
  #else
  const mat2 spin=mat2(1.);
  vec2 wide=aspect*.0125;
  #endif
  for(int i=0;i<TAPS;i++){
    #ifdef RICH
      if(i>=taps) break;
      float f = (float(i)+.5)/float(taps);
    #else
      float f = (float(i)+.5)/float(TAPS);
    #endif
    vec2 sampleOffset=a*sqrt(f)*aspect;
    vec2 dir=blur*sampleOffset + drive*(f-.5);
    vec2 tap=uv+dir;
    float dz=metres(tap)-z;
    float w=1.0-smoothstep(.8,2.1,abs(dz)/depthWindow);
    colour += min(textureLod(frame,tap,0.).rgb,vec3(12.))*w;
    weight += w;
    vec3 shine = textureLod(frame,uv+(spin*a)*sqrt(f)*wide,0.).rgb;
    float br = max(max(shine.r,shine.g),shine.b);
    glow+=shine*smoothstep(.91,2.4,br)*min(1.,4./max(br,.01));
    #ifdef RICH
    // A second, wider reach settles the big props onto the table.
    vec2 s2=sampleOffset*min(.075,horizon*3.6);
    float h2=z-metres(uv+s2), b2=z-metres(uv-s2);
    blocked+=.7*smoothstep(.04,.5,min(h2,b2)+.29*max(h2,b2))*(1.-smoothstep(.7,2.2,max(abs(h2),abs(b2))));
    #endif
    #ifdef DETAIL
    // A small depth horizon under tyres, props and track mouldings. Long
    // depth discontinuities are silhouettes and must never acquire a halo.
    vec2 s=sampleOffset*horizon;
    float h = z-metres(uv+s);
    float b = z-metres(uv-s);
    blocked+=smoothstep(.01,.17,min(h,b)+.29*max(h,b))*(1.-smoothstep(.23,.82,max(abs(h),abs(b))));
    #endif
    a=mat2(-.73737,.67549,-.67549,-.73737)*a;
  }
  #ifdef RICH
    float k = 1. / float(taps);
  #else
    float k = 1. / float(TAPS);
  #endif
  colour=mix(original,colour/weight,clamp(.23+farBlur*1.35+closeBlur*.87+speed*edge,0.,1.));
  // Far away the same test would only pencil an outline around each shelf.
  colour*=1.-min(.43,blocked*k*.84)*(1.-smoothstep(16.,42.,z));
  colour+=glow*k*mix(.17,.33,night);
  // A subtle highlight shoulder and cool skylight in the shade.
  colour *= mix(vec3(1.,1.01,1.035),vec3(.95,.99,1.05),night);
  float lum=luma(colour);
  colour=mix(vec3(lum),colour,1.055);
  colour+=vec3(.002,.003,.006)*(1.-smoothstep(.0,.24,lum));
  colour*=max(.54,1.055-r*.85);
  colour*=mix(vec3(.82,.85,.96),vec3(1.,1.,1.),smoothstep(.0,.49,lum));
  // Brief speed lines in peripheral vision. Keep the centre clear so the
  // next car and the landing zone stay readable at maximum acceleration.
  if(speed>.0 && r>.078){
    float angle=atan(off.y,off.x);
    float lane=floor(angle*39.);
    float rand=fract(sin(lane*13.4)*1874.4);
    float streak=1.-smoothstep(.0,.132,abs(fract(angle*39.)-.5));
    float flow=smoothstep(.72,1.,fract(-sqrt(r)*1.62+time*(1.9+rand)+rand*1.35));
    float fan=streak*flow*smoothstep(.078,.39,r)*speed*speed;
    colour+=vec3(.49,.85,1.)*fan*(.26+kick*.42);
  }
  colour+=vec3(.0,.11,.14)*kick*edge*edge;
  colour+=vec3(.23,.025,.004)*action.x*edge;
  colour+=vec3(.22,.112,.006)*action.y*edge;
  gl_FragColor=vec4(max(colour,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function miniatureLens(renderer, high, night, reduced) {
  if (!renderer?.isWebGLRenderer || !renderer.extensions.has("EXT_color_buffer_float")) return;
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples: high ? 4 : 0,
  });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const viewport = new T.Vector4();
  const uniforms = {
    frame: { value: target.texture },
    depthMap: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    clipPair: { value: new T.Vector2() },
    night: { value: night ? 1 : 0 },
    time: { value: 0 },
    speed: { value: 0 },
    kick: { value: 0 },
    action: { value: new T.Vector2() },
    taps: { value: 26 },
  };
  const filter = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      defines: high > 1 ? { TAPS: 26, DETAIL: 1, RICH: 1 } : high ? { TAPS: 10, DETAIL: 1 } : { TAPS: 5 },
      vertexShader: SCREEN,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    }),
  );
  filter.frustumCulled = false;
  scene.add(filter);
  let parent;
  return {
    // A small miss on a 120 Hz screen costs less than reallocating both
    // multisampled buffers mid-corner. This is a resize threshold. The
    // renderer still draws every frame and scales down under sustained load.
    minFrameTime: high > 1 ? 1 / 112 : high ? 1 / 90 : 0,
    ease(level) {
      uniforms.taps.value = [26, 20, 14, 10][level];
    },
    open(view, c, ready, tick) {
      parent = renderer.getRenderTarget();
      renderer.getViewport(viewport);
      const ratio = renderer.getPixelRatio();
      // Round up to even dimensions to share one target across odd splits.
      const w = 2 * Math.ceil(viewport.z * ratio * 0.5),
        h = 2 * Math.ceil(viewport.w * ratio * 0.5);
      target.setSize(Math.max(2, w), Math.max(2, h));
      uniforms.pixel.value.set(1 / target.width, 1 / target.height);
      uniforms.clipPair.value.set(view.near, 1 - view.near / view.far);
      uniforms.time.value = tick / 60;
      uniforms.kick.value = !ready && c.boost > 0 ? Math.min(1, c.boost * 6) : 0;
      uniforms.speed.value = ready || reduced ? 0 : Math.min(1, Math.max(0, c.speed - 17) / 14);
      uniforms.action.value.set(
        reduced ? 0 : Math.min(1, c.stun * 3),
        reduced ? 0 : Math.max(0, (c.glowUntil - tick) / 18) || 0,
      );
      renderer.setRenderTarget(target);
      return target.height;
    },
    close() {
      renderer.setRenderTarget(parent);
      renderer.render(scene, camera);
    },
    dispose() {
      target.dispose();
      filter.material.dispose();
      filter.geometry.dispose();
    },
  };
}
