// Cinematic HDR post-processing composer for Ironveil Duel:
// RenderPass -> UnrealBloomPass -> Filmic Vignette & Split-Tone Grade -> OutputPass.
// Safe no-op in headless Node or when renderer lacks a live WebGL2 context.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.34 },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.09 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uFlash: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uTint;
    uniform float uFlash;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      // Subtle contrast & color saturation punch.
      c = max(vec3(0.0), (c - 0.5) * uContrast + 0.5);
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(lum), c, uSaturation);
      c *= uTint;
      // Super / lightning flash lift.
      c += vec3(uFlash * 0.24);
      // Soft atmospheric edge vignette framing the fighters cleanly.
      vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
      float vig = smoothstep(0.32, 0.92, length(d));
      c *= 1.0 - vig * uVignette;
      gl_FragColor = vec4(c, tex.a);
    }
  `,
};

export function createIronveilComposer(renderer, scene, camera, stageKey = "courtyard", high = true) {
  if (!renderer || typeof window === "undefined") return null;
  try {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    const w = Math.max(1, size.x);
    const h = Math.max(1, size.y);
    const pr = renderer.getPixelRatio();

    const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)), {
      type: THREE.HalfFloatType,
      samples: high ? 2 : 0,
    });
    const composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);

    composer.addPass(new RenderPass(scene, camera));

    // Restrained HDR bloom: makes braziers, lava veins, lantern cores, sparks,
    // Vesper's emissive runes, and EX shockwaves glow cleanly without washing out faces.
    const bloomStrength = stageKey === "crucible" ? 0.44 : stageKey === "storm" ? 0.40 : 0.36;
    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), bloomStrength, 0.48, 0.84);
    composer.addPass(bloom);

    const grade = new ShaderPass(CinematicGradeShader);
    grade.uniforms.uVignette.value = stageKey === "storm" ? 0.38 : 0.32;
    grade.uniforms.uContrast.value = 1.06;
    grade.uniforms.uSaturation.value = stageKey === "storm" ? 1.06 : 1.10;
    grade.uniforms.uTint.value.set(
      stageKey === "storm" ? 0.96 : 1.02,
      stageKey === "storm" ? 0.99 : 0.99,
      stageKey === "storm" ? 1.05 : 0.96,
    );
    composer.addPass(grade);
    composer.addPass(new OutputPass());

    bloom.setSize(w * pr * .65, h * pr * .65);
    const drawFn = () => {
      composer.render();
    };
    drawFn.setFlash = (v) => {
      grade.uniforms.uFlash.value = v;
    };
    drawFn.resize = (rw, rh, rpr) => {
      composer.setPixelRatio(rpr);
      composer.setSize(rw, rh);
      bloom.setSize(rw * rpr * .65, rh * rpr * .65);
    };
    drawFn.dispose = () => {
      bloom.dispose();
      composer.dispose();
      rt.dispose();
    };
    return drawFn;
  } catch {
    return null;
  }
}
