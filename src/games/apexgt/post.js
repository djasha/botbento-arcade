// Frame pipeline: wet-road mirror, HDR scene, bloom, film grade, ACES output.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const Grade = {
  uniforms: { tDiffuse: { value: null }, uSpeed: { value: 0 }, uBoost: { value: 0 }, uHit: { value: 0 }, uAspect: { value: 1.6 }, uTime: { value: 0 } },
  vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;uniform float uSpeed,uBoost,uHit,uAspect,uTime;varying vec2 vUv;
    void main(){
      vec2 p=vUv-vec2(.5,.47);float r=length(p*vec2(min(uAspect,1.8)/1.6,1.));float edge=smoothstep(.22,.82,r);
      // Radial smear and colour fringing build with speed, and spike on ERS.
      float smear=edge*(uSpeed*.016+uBoost*.020);float split=edge*edge*(uBoost*.0032+uHit*.004);
      vec3 c=vec3(0.);float w=0.;
      for(int i=0;i<6;i++){float t=float(i)/5.;float k=1.-t*.55;vec2 q=vUv-p*smear*t;
        c+=vec3(texture2D(tDiffuse,q-p*split).r,texture2D(tDiffuse,q).g,texture2D(tDiffuse,q+p*split).b)*k;w+=k;}
      c/=w;
      float l=dot(c,vec3(.2126,.7152,.0722));
      // Teal shadows against amber highlights, with a gentle toe.
      c*=mix(vec3(.90,.98,1.10),vec3(1.05,1.,.94),smoothstep(.02,.65,l));
      c=mix(vec3(l),c,1.16+.05*uBoost);
      c*=mix(.88,1.14,smoothstep(.0,.42,l));
      c*=1.-edge*(.30+.20*uSpeed+.14*uBoost);
      c+=vec3(.02,.10,.18)*uBoost*edge*.35;
      float g=fract(sin(dot(gl_FragCoord.xy+uTime*61.,vec2(12.9898,78.233)))*43758.5453)-.5;
      gl_FragColor=vec4(max(c+g*.0065*(.3+sqrt(max(l,0.))),0.),1.);
    }`,
};

// Renders the scene from below the local road plane into a mip-mapped HDR target.
function createMirror(renderer, scene, camera, look) {
  const size = new THREE.Vector2(), target = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 });
  const eye = new THREE.PerspectiveCamera(), plane = new THREE.Plane(), n = new THREE.Vector3(), v = new THREE.Vector3(), o = new THREE.Vector3(), clip = new THREE.Vector4(), q = new THREE.Vector4(), rot = new THREE.Matrix4();
  const at = new THREE.Vector3(), aim = new THREE.Vector3(), shown = [];
  const api = {
    origin: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), hidden: [], target,
    resize() { renderer.getDrawingBufferSize(size); target.setSize(Math.max(64, size.x >> 1), Math.max(64, size.y >> 1)); },
    render() {
      n.copy(api.normal); camera.updateMatrixWorld(); o.setFromMatrixPosition(camera.matrixWorld);
      v.subVectors(api.origin, o);
      if (v.dot(n) > 0) return;
      v.reflect(n).negate().add(api.origin);
      rot.extractRotation(camera.matrixWorld);
      at.set(0, 0, -1).applyMatrix4(rot).add(o);
      aim.subVectors(api.origin, at).reflect(n).negate().add(api.origin);
      eye.position.copy(v);
      eye.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
      eye.lookAt(aim);
      eye.near = camera.near; eye.far = camera.far;
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      look.mirror.uMirrorMatrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      // Oblique near plane: nothing under the road may leak into the reflection.
      plane.setFromNormalAndCoplanarPoint(n, api.origin).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = eye.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - .003; e[14] = clip.w;
      const shadows = renderer.shadowMap.autoUpdate, before = renderer.getRenderTarget();
      api.hidden.forEach((m, i) => { shown[i] = m.visible; m.visible = false; });
      look.mirror.uMirrorOn.value = 0;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, eye);
      renderer.setRenderTarget(before);
      renderer.shadowMap.autoUpdate = shadows;
      api.hidden.forEach((m, i) => { m.visible = shown[i]; });
      look.mirror.uMirror.value = target.texture;
      look.mirror.uMirrorOn.value = 1;
    },
    dispose() { target.dispose(); look.mirror.uMirror.value = null; },
  };
  api.resize();
  return api;
}

export function createApexPost({ renderer, scene, camera, look, high }) {
  if (typeof window === "undefined" || !renderer?.getContext) return null;
  const size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(Math.max(1, size.x * ratio), Math.max(1, size.y * ratio), { type: THREE.HalfFloatType, samples: high ? 2 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(ratio);
  composer.setSize(size.x, size.y);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), .17, .52, 1.3), grade = new ShaderPass(Grade), output = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  // Phones keep the smooth HDR image and drop the mirror, bloom and smear.
  if (high) { composer.addPass(bloom); composer.addPass(grade); }
  composer.addPass(output);
  const mirror = high ? createMirror(renderer, scene, camera, look) : null;
  grade.uniforms.uAspect.value = size.x / size.y;
  bloom.setSize(size.x * ratio * .65, size.y * ratio * .65);
  let disposed = false;
  const draw = () => { mirror?.render(); composer.render(); };
  Object.assign(draw, {
    mirror, uniforms: grade.uniforms, bloom,
    resize(w, h, dpr) { composer.setPixelRatio(dpr); composer.setSize(w, h); bloom.setSize(w * dpr * .65, h * dpr * .65); mirror?.resize(); grade.uniforms.uAspect.value = w / h; },
    dispose() {
      if (disposed) return;
      disposed = true;
      // The composer owns both ping-pong targets, including the supplied one.
      mirror?.dispose();
      bloom.materialHighPassFilter.dispose();
      bloom.dispose(); grade.dispose(); output.dispose(); composer.dispose();
    },
  });
  return draw;
}
