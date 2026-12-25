// One HDR scene, a quarter-size highlight gather and one final composite.
// Alpha marks polished deck pixels. Projecting the walkers' foot line lets us
// reflect the visible show without skinning or lighting the cast a second time.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const fullscreen = `varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const highlights = `varying vec2 vUv;
uniform sampler2D image;
uniform vec2 pixel;
vec3 bright(vec2 offset) {
  vec3 c = min(texture2D(image, vUv + offset * pixel).rgb, vec3(6.));
  return max(c - 1.05, 0.) * .2;
}
void main(){
  vec2 d=vec2(1.,-1.);
  // Gather a soft shoulder here, at 1/16th of the output pixel count.
  vec3 glow=bright(d)+bright(-d)+bright(d.xx)+bright(d.yy);
  d*=5.;
  glow+=bright(d)+bright(-d)+bright(d.xx)+bright(d.yy);
  gl_FragColor=vec4(glow/8.,1.);
}`;
const composite = `varying vec2 vUv;
uniform sampler2D image, glow;
uniform vec2 footLine;
uniform vec3 warm;
uniform float bloom, uFlash, uFade;
void main(){
  vec4 base=texture2D(image,vUv);
  vec3 c=base.rgb;
  if(base.a<.98){
    float h=dot(footLine,vec2(vUv.x,1.))-vUv.y;
    vec2 r=vec2(vUv.x,vUv.y+2.*h);
    float smear=.003+.012*abs(h);
    vec3 reflected=.5*texture2D(image,r).rgb+
      .25*(texture2D(image,r+vec2(0.,smear)).rgb+texture2D(image,r-vec2(0.,smear)).rgb);
    c=mix(c,min(reflected,vec3(3.)),.36*(1.-base.a)*(1.-smoothstep(.55,1.,r.y)));
  }
  c+=texture2D(glow,vUv).rgb*(5.*bloom);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,1.13)*mix(vec3(1.),warm,smoothstep(0.,.8,l));
  c=.18*pow(max(c,0.)/.18,vec3(1.07));
  c+=vec3(1.,.97,.93)*uFlash;
  c*=1.-smoothstep(.35,.95,length((vUv-.5)*vec2(.95,1.05)))*.42;
  gl_FragColor=vec4(c*(1.-uFade),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// The atelier pans and zooms by shifting its projection. Bake the stationary
// architecture once with overscan and depth so actors can pass behind the table.
function studioPlate(renderer, scene, camera, atelier, sun, sky, high) {
  const a = atelier.live, overscan = 1.35;
  const plate = new T.WebGLRenderTarget(1, 1, { type: high ? T.HalfFloatType : T.UnsignedByteType, depthTexture: new T.DepthTexture(1, 1) });
  const uv = new T.Vector4(), bake = new T.PerspectiveCamera();
  const mat = new T.ShaderMaterial({
    uniforms: { image: { value: plate.texture }, depth: { value: plate.depthTexture }, crop: { value: uv } },
    vertexShader: fullscreen,
    fragmentShader: `uniform sampler2D image,depth; uniform vec4 crop; varying vec2 vUv;
      void main(){vec2 p=vUv*crop.xy+crop.zw; gl_FragColor=texture2D(image,p); gl_FragDepth=texture2D(depth,p).r;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  backdrop.frustumCulled = false; backdrop.renderOrder = -100;
  atelier.root.traverse(o => { if (o.isMesh) o.layers.set(1); });
  for (const o of [a.samples, a.glow, a.sign, a.sew, a.motes, ...a.liquids, ...a.turn.map(v => v.screen)]) {
    o.traverse(m => m.layers.set(0));
  }
  for (const o of sky) o.layers.enable(1);
  scene.traverse(o => { if (o.isLight) o.layers.enable(1); });
  atelier.root.add(backdrop);
  let aspect = -1;
  return {
    prepare(width, height) {
      if (aspect !== camera.aspect) {
        aspect = camera.aspect;
        bake.copy(camera, false); bake.layers.set(1); bake.clearViewOffset();
        bake.zoom = 1 / overscan; bake.updateProjectionMatrix();
        plate.setSize(Math.ceil(width * overscan), Math.ceil(height * overscan));
        sun.castShadow = high;
        renderer.setRenderTarget(plate);
        renderer.render(scene, bake);
        sun.castShadow = false;
      }
      const m = camera.projectionMatrix.elements, b = bake.projectionMatrix.elements;
      const x = b[0] / m[0], y = b[5] / m[5];
      uv.set(x, y, .5 * (1 - x + m[8] * x), .5 * (1 - y + m[9] * y));
    },
    dispose() { plate.dispose(); },
  };
}

export function pipeline(renderer, scene, camera, atelier, runway, sun, sky, look, neon, high) {
  const plate = studioPlate(renderer, scene, camera, atelier, sun, sky, high);
  if (!high) {
    const draw = () => {
      if (atelier.root.visible) plate.prepare(renderer.domElement.width, renderer.domElement.height);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    };
    draw.compile = () => renderer.compile(scene, camera);
    draw.dispose = plate.dispose;
    return draw;
  }
  const size = renderer.getDrawingBufferSize(new T.Vector2());
  const image = new T.WebGLRenderTarget(size.x, size.y, { type: T.HalfFloatType });
  const glow = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const u = {
    image: { value: image.texture }, glow: { value: glow.texture },
    warm: { value: neon ? new T.Vector3(1.02,.97,1.06) : new T.Vector3(1.05,1,.95) },
    pixel: { value: new T.Vector2() }, footLine: { value: new T.Vector2() }, bloom: { value: look.bloom },
    uFlash: { value: 0 }, uFade: { value: 0 },
  };
  const pass = fragmentShader => new FullScreenQuad(new T.ShaderMaterial({
    vertexShader: fullscreen, fragmentShader, uniforms: u, depthTest: false, depthWrite: false,
  }));
  const bright = pass(highlights), grade = pass(composite);
  const left = new T.Vector3(), right = new T.Vector3();
  const draw = () => {
    if (atelier.root.visible) plate.prepare(image.width, image.height);
    renderer.setRenderTarget(image);
    renderer.render(scene, camera);
    if (runway.root.visible) {
      const z = runway.root.position.z + runway.live.z;
      left.set(-1, runway.live.height, z).project(camera);
      right.set(1, runway.live.height, z).project(camera);
      const slope = (right.y - left.y) / (right.x - left.x || 1);
      u.footLine.value.set(slope, (left.y + 1 - slope * (left.x + 1)) * .5);
    }
    // Both triangles overwrite every colour sample, with depth disabled.
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(glow); bright.render(renderer);
    renderer.setRenderTarget(null); grade.render(renderer);
    renderer.autoClear = clear;
  };
  draw.u = u;
  draw.compile = () => {
    renderer.setRenderTarget(image);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(null);
  };
  draw.resize = (w, h, dpr) => {
    const x = Math.max(1, Math.floor(w * dpr)), y = Math.max(1, Math.floor(h * dpr));
    image.setSize(x, y); glow.setSize(Math.ceil(x / 4), Math.ceil(y / 4));
    u.pixel.value.set(1 / x, 1 / y);
  };
  draw.resize(size.x, size.y, 1);
  draw.dispose = () => {
    plate.dispose(); image.dispose(); glow.dispose();
    for (const quad of [bright, grade]) { quad.material.dispose(); quad.dispose(); }
  };
  return draw;
}
