// A seasonal river on the canyon floor. Its bed is the canyon itself, so the
// shallows, the deep pools and the shoreline follow the ground without extra art.
import * as THREE from "three";
import { atZ, Z_FAR, Z_NEAR } from "./route.js";
import { HAZE } from "./air.js";
import { ground } from "./canyon.js";
import { createWaterMaterial } from "../../pbr-craft.js";

export const WASH = -44;   // Water level below the deck.

export function washGeometry(gap = 1) {
  const from = -28, to = 224, across = Math.max(4, Math.round(36 / gap)), rows = Math.max(8, Math.round((Z_NEAR - Z_FAR) / (13 * gap)));
  const pos = [], depth = [], index = [];
  for (let i = 0; i <= rows; i++) {
    const z = Z_NEAR + (Z_FAR - Z_NEAR) * i / rows, mid = atZ(z);
    for (let j = 0; j <= across; j++) {
      const u = from + (to - from) * j / across;
      pos.push(mid.x + u, mid.y + WASH, z);
      depth.push(WASH - ground(u, z));
    }
  }
  const w = across + 1;
  for (let i = 0; i < rows; i++) for (let j = 0; j < across; j++) {
    const k = i * w + j;
    // Dry cells are left out, so the card never shades them.
    if (Math.max(depth[k], depth[k + 1], depth[k + w], depth[k + w + 1]) > 0) index.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("depth", new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  return g;
}

export function createWash(root, air, surfaces, { gap = 1 } = {}) {
  const water = new THREE.Mesh(washGeometry(gap), createWaterMaterial({
    uniforms: air, waves: surfaces.detail("water"), sun: air.uSun, time: air.uTime,
    light: 0xffcf9a, bed: 0xa8622f, deep: 0x0c3b40, clarity: 1.7, chop: .36, scale: .06, gloss: 1.7, flow: [.012, .055],
    // What still water sees from down there: pale sky above lit red walls.
    sky: `${HAZE} vec3 craftSky(vec3 d){ vec3 c = mix(hazeLight(d)*1.25, vec3(.24,.42,.60), smoothstep(.02,.45,d.y));
      float wall = smoothstep(.1,.8,-d.x), top = .10+.42*wall+.10*texture2D(uNoise, vec2(d.z*.6, .3)).r;
      return mix(c, vec3(.62,.27,.12)*(.5+.6*wall), smoothstep(top+.05, top-.05, d.y)*.85); }`,
    air: "vec3 craftAir(vec3 c, vec3 at){ vec3 r = at-cameraPosition; float l = length(r); r /= l; return mix(c, hazeLight(r), hazeAmount(cameraPosition, r, l)*.55); }",
  }));
  water.name = "Canyon wash";
  water.renderOrder = -1;
  root.add(water);
  return water;
}
