import * as T from 'three';
import { hook, hotCore, inject, rimLight, translucent } from '../pbr-craft.js';

export const sun = new T.Vector3(-4, 10, 3).normalize();
export const sky = new T.Vector3(1, 2, -6).normalize();

// Apply only to live lamps. The exportable spring keeps its vertex paints.
// Hanging lamps include the cord and tassel, outside the paper cylinder.
export function paper(detail, hanging = false) {
  const m = new T.MeshStandardMaterial({ name: hanging ? 'Garland paper' : 'lamp-glow',
    vertexColors: true, roughness: .76, emissive: 0xffbd64, emissiveIntensity: 2.5 });
  detail(m, 'cloth', { project: 'position.xy + position.z * vec2(.6,.13)', scale: 9, bump: .26, cavity: .45 });
  const mask = hanging ? 'smoothstep(-.18,-.13,vPaper)*(1.-smoothstep(-.05,-.009,vPaper))' : '1.';
  translucent(m, { sun: sky, tint: 0xffb15d, thin: .52, mask: '(' + mask + ')*gDetail.b' });
  rimLight(m, { sun, tint: 0xffce85, strength: .48, power: 2.8, shadowed: false });
  hotCore(m, { white: .32 });
  return hook(m, 'paper' + hanging, shader => {
    shader.vertexShader = 'varying float vPaper;\n' + inject(shader.vertexShader, '#include <begin_vertex>', 'vPaper=position.y;');
    shader.fragmentShader = 'varying float vPaper;\n' + inject(shader.fragmentShader, '#include <emissivemap_fragment>',
      `totalEmissiveRadiance *= diffuseColor.rgb * (.65+.35*gDetail.b) * (${mask});`);
  });
}
