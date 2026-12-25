// Tattered war flags along the parapet and a pennant for every aerial. The cloth
// is thin: with the sun behind it the red glows, and folds and holes stay dark.
import * as THREE from "three";
import { LENGTH } from "./sim.js";
import { Kit } from "./kit.js";
import { dusty } from "./air.js";
import { noise } from "./canyon.js";
import { at, instances, standing } from "./overpass.js";
import { bannerGeometry, surfaceDetail, translucent, windBlown, windDepth } from "../../pbr-craft.js";

const dye = (air, surfaces, wind, big) => {
  const cloth = dusty(new THREE.MeshStandardMaterial({ color: 0x7e241a, roughness: 1, metalness: 0, side: THREE.DoubleSide }), air, {
    key: "flag" + big, dust: .22,
    extra(shader) {
      // Dirt creeps in from the ragged edge, over a black brand painted by hand.
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
        { vec2 f = vCraftUv; float n = texture2D(uNoise, f*vec2(.9,.6) + vSeed).g; vec2 q = (f-vec2(.40,.5))*vec2(${big ? "1.7" : "2.1"},1.);
          float ring = smoothstep(.055,.035,abs(length(q)-.24)), bar = smoothstep(.05,.03,abs(q.y+q.x*.0))*step(abs(q.x),.36);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018,.012,.010), max(ring,bar)*smoothstep(.36,.50,n)*.92);
          diffuseColor.rgb *= .62 + .7*n; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10,.055,.035), smoothstep(.62,1.,f.x+(n-.5)*.5)*.6); }`);
    },
  });
  surfaceDetail(cloth, { map: surfaces.detail("cloth"), scale: big ? 2 : 1, bump: 1.4 });
  // Doubled cloth at the hoist and hems stays dark, and creases break up the glow.
  translucent(cloth, { sun: air.uSun, tint: 0xff7a44, thin: .13, spread: 7, mask: "(.2+.8*gDetail.b*gDetail.b)*(1.-.75*gDust)*(.4+.6*smoothstep(.03,.16,vCraftUv.x))*(.5+.5*smoothstep(0.,.10,.5-abs(vCraftUv.y-.5)))*(.55+.9*smoothstep(.2,.8,sin(vCraftUv.x*17.+vCraftUv.y*5.)*.5+.5))" });
  return windBlown(cloth, wind);
};

export function createFlags(root, air, surfaces, steel, { count = 86 } = {}) {
  const poles = [], cloths = [[], [], []];
  for (let i = 0; i < count; i++) {
    const d = 34 + i * (LENGTH + 260) / count, side = noise(i * 7.3, 61) > .36 ? 1 : -1;
    if (!standing(d - 2) || !standing(d + 2)) continue;
    // The gale crosses the road, so cloth streams right and a little back.
    const lean = (noise(i * 3.1, 67) - .5) * .5;
    poles.push(at(d, side * 10.22, .12));
    cloths[i % 3].push(at(d, side * 10.22, 3.62, -.42 + lean));
  }
  const kit = new Kit().rod("p", [0, 0, 0], [0, 4.4, 0], .038, 7).box("p", .16, .34, .16, 0, .17, 0).ball("p", .06, 0, 4.42, 0, 8, 6).box("p", .12, .05, .12, 0, 4.22, 0).box("p", .12, .05, .12, 0, 3.02, 0);
  instances(root, kit.bake("p"), steel.dark, poles, { group: 420 });
  const wind = { time: air.uTime, amount: .19, length: 1.9, speed: 7.5 }, cloth = dye(air, surfaces, wind, true), depth = windDepth(wind);
  cloths.forEach((poses, i) => {
    const flag = bannerGeometry({ width: [2.5, 2.1, 2.9][i], height: [1.25, 1.35, 1.1][i], tatter: [.42, .55, .34][i], taper: [.1, 0, .45][i], seed: 5 + i });
    for (const mesh of instances(root, flag, cloth, poses, { group: 420 })) {
      mesh.name = "War flag";
      mesh.customDepthMaterial = depth;
      // Waves leave the flat sheet, so give the culler some slack.
      mesh.computeBoundingSphere();
      mesh.boundingSphere.radius += 1;
    }
  });
}

// One geometry and one material for the whole field.
export function pennants(air, surfaces) {
  const geometry = bannerGeometry({ width: .52, height: .24, across: 10, down: 4, tatter: .4, taper: .55, seed: 3 });
  const material = dye(air, surfaces, { time: air.uTime, amount: .045, length: .46, speed: 21 }, false);
  return () => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "Pennant";
    mesh.position.set(-.735, 1.80, 1.93);
    mesh.rotation.y = -Math.PI / 2;
    return mesh;
  };
}
