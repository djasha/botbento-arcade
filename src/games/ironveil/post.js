// Cinematic HDR post-processing composer for Ironveil Duel:
// RenderPass -> UnrealBloomPass -> Filmic Vignette & Split-Tone Grade -> OutputPass.
// Safe no-op in headless Node or when renderer lacks a live WebGL2 context.
import * as THREE from "three";
import { createHdrFinish } from "../../pbr-craft.js";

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

export function createIronveilComposer(renderer, scene, camera, stageKey, high, mirror) {
  const storm = stageKey === "storm";
  const draw = createHdrFinish(renderer, scene, camera, {
    high, grade: CinematicGradeShader, prepare: () => mirror?.render(),
    strength: stageKey === "crucible" ? .44 : storm ? .40 : .36,
    radius: .48, threshold: 1.5, ceiling: 5, scale: high ? .56 : .32,
  });
  if (!draw) return null;
  const grade = draw.uniforms;
  grade.uVignette.value = storm ? .38 : .32;
  grade.uContrast.value = 1.06;
  grade.uSaturation.value = storm ? 1.06 : 1.10;
  grade.uTint.value.set(storm ? .96 : 1.02, .99, storm ? 1.05 : .96);
  draw.setFlash = value => { grade.uFlash.value = value; };
  return draw;
}
