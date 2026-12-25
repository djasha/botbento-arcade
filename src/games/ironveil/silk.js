import * as T from "three";
import { bannerGeometry, hook, inject, rimLight, translucent, windBlown } from "../../pbr-craft.js";

// Hang the long axes down from the four lantern arms. The hem and crest
// are dyed into the weave, so they travel with the fabric in the same draw.
export function silkBanners(root, stage, sun, detail) {
  const time = { value: 0 };
  const silk = detail(new T.MeshStandardMaterial({
    color: stage.id === "storm-dojo" ? 0x214175 : 0x8a2020,
    roughness: .79, side: T.DoubleSide,
  }), "cloth", { uv: "vCraftUv*vec2(4.,1.)", bump: .48 });
  hook(silk, "court crest", shader => {
    shader.fragmentShader = inject(shader.fragmentShader, "#include <color_fragment>", `
      vec2 stitch = abs(vCraftUv-vec2(.68,.5));
      float braid = min(abs(stitch.y-.434),abs(vCraftUv.x-.931)*4.);
      float crest = abs(4.*stitch.x + stitch.y - .29);
      float thread = 1.-smoothstep(.011,.028,min(braid,crest));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.82,.39,.11),thread);`);
  });
  translucent(silk, { sun, tint: stage.sun, thin: .56, mask: "1.-thread*.72" });
  windBlown(silk, { time, amount: .096, length: 2.15, speed: 2.45 });
  const banners = new T.InstancedMesh(bannerGeometry({ width: 3.1, height: .78, tatter: 0, taper: .08 }), silk, 4);
  banners.name = "Court silk";
  const pose = new T.Matrix4().makeRotationZ(-Math.PI/2);
  [-5.9,-2.55,2.55,5.9].forEach((x,i) => {
    const outer = Math.abs(x)>4;
    banners.setMatrixAt(i, pose.setPosition(x, outer ? 5.6 : 4.7, outer ? -3.03 : -5.23));
  });
  root.add(banners);
  return time;
}

export function fighterFinish(root, stage, sun, detail) {
  const seen = new Set();
  root.traverse(node => {
    if (!node.isMesh) return;
    for (const m of [node.material].flat()) {
      if (!m.isMeshStandardMaterial || seen.has(m)) continue;
      seen.add(m);
      rimLight(m, { sun, tint: stage.rim, cool: stage.fill, strength: .94, power: 3.3, shadowed: false });
      if (m.metalness > .5) {
        m.roughness = m.roughnessMap ? .64 : .31;
        detail(m, "steel", { scale: 2.7, bump: .82, rough: .58 });
      } else if (m.roughness > .56) {
        m.roughness = .83;
        detail(m, "cloth", { scale: 2, bump: .38, rough: .5 });
      }
    }
  });
}
