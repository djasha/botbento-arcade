import * as THREE from "three";

// Project layered stone in world metres. The thin vein bands follow the
// strata around folds instead of repeating on each triangular patch.
export function cliffMaterial(grain, relief) {
  return new THREE.ShaderMaterial({
    uniforms: { rockNoise: { value: grain }, relief: { value: relief } },
    side: THREE.DoubleSide,
    vertexColors: true,
    vertexShader: /* glsl */ `
      varying vec3 point;
      varying vec3 tint;
      void main() {
        point = position;
        tint = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D rockNoise, relief;
      varying vec3 point;
      varying vec3 tint;
      void main() {
        vec3 norm = normalize(cross(dFdx(point), dFdy(point)));
        vec2 plane = vec2(point.z + point.x * 0.53, point.y + point.z * 0.12);
        vec4 macro = texture2D(rockNoise, plane * vec2(0.0016, 0.0038));
        vec2 fold = plane + 0.94 * macro.xy + vec2(0.1 * plane.y, 0.045 * plane.x);
        vec4 chip = texture2D(rockNoise, fold * vec2(0.0091, 0.006));
        vec4 speck = texture2D(rockNoise, fold * vec2(0.061, 0.11));
        vec4 mineral = texture2D(rockNoise, fold * vec2(0.32, 0.61));
        float base = dot(macro.xy, vec2(0.57, 0.43));
        float mica = 0.56 * chip.r + 0.3 * speck.g + 0.14 * mineral.b;
        float fissure = abs(chip.a * 0.72 + macro.g * 0.28 + speck.g * 0.08 - 0.51);
        float vein = smoothstep(0.017, 0.065, fissure);
        float bedding = fold.y * 2.3 + 0.64 * chip.x + 0.15 * speck.r;
        float strata = 1. - smoothstep(0.021, 0.093 + min(0.15, fwidth(bedding)), abs(fract(bedding) - 0.5));
        vec4 stoneMap = texture2D(relief, plane * vec2(.16,.31));
        float seep = smoothstep(.43,.71,.62*stoneMap.b+.38*macro.z);
        float roughness = mix(.9,.18,seep);
        vec3 tangent = normalize(cross(norm,abs(norm.y)<.98 ? vec3(0,1,0) : vec3(1,0,0)));
        norm = normalize(norm + (stoneMap.r-.5)*tangent + (stoneMap.g-.5)*cross(norm,tangent));
        float sun = max(0., dot(norm, normalize(vec3(-0.79, 0.61, -0.32))));
        vec3 original = pow(tint, vec3(0.455));
        vec3 stone = mix(vec3(0.17, 0.16, 0.19), vec3(0.68, 0.58, 0.48), base);
        vec3 albedo = mix(original, stone, 0.54);
        float moss = smoothstep(0.575, 0.77, macro.w * 0.48 + chip.b * 0.31 + speck.w * 0.21 +
          clamp(norm.y, 0., 1.) * 0.09);
        albedo = mix(albedo, mix(vec3(0.12,0.2,0.115), vec3(0.38,0.44,0.2), mica), moss * 0.85);
        float cracks = mix(0.73, 1., vein) * (1. - strata * 0.22);
        vec3 col = albedo * (0.49 + 0.72 * sun) * (0.52 + 0.82 * mica + mineral.z * 0.12) * cracks;
        col += vec3(0.028, 0.026, 0.039) + vec3(0.033, 0.021, 0.014) * speck.r;
        vec3 eye = normalize(cameraPosition-point);
        float sheen = pow(1.-clamp(dot(norm,eye),0.,1.),3.);
        float glint = max(0.,dot(reflect(-eye,norm),normalize(vec3(-.79,.61,-.32))));
        col *= (1.-.19*seep)*(1.-.22*stoneMap.a);
        col += (1.-roughness)*(vec3(.19,.24,.29)*sheen+vec3(.48,.31,.18)*pow(glint,64.));
        float dist = length(point - cameraPosition) * 0.0046;
        col = mix(col, vec3(0.89,0.785,0.728), 1. - exp(-dist * dist));
        gl_FragColor = vec4(pow(col, vec3(2.2)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
