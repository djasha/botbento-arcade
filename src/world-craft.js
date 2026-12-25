// Per-world ownership for packed textures hidden inside onBeforeCompile hooks.
// A batch without UVs can project its undeformed, local vertices instead.
import { craftDetail, createHdrFinish, surfaceDetail, useFilmic } from "./pbr-craft.js";

export function detailPalette(high) {
  const maps = new Map();
  function detail(material, kind, options = {}) {
    return surfaceDetail(material, { map: detail.map(kind), ...options });
  }
  detail.map = kind => {
    if (!maps.has(kind)) maps.set(kind, craftDetail(kind, high ? {} : { size: 128, anisotropy: 1 }));
    return maps.get(kind);
  };
  detail.dispose = () => {
    for (const texture of maps.values()) texture.dispose();
    maps.clear();
  };
  return detail;
}

// The stage owns the draw callback and releases its targets on replacement.
// Performance mode goes directly to ACES and keeps the local lamp halos.
export function filmFinish(renderer, scene, camera, setDraw, high, { exposure = 1, ...bloom }) {
  const restore = useFilmic(renderer, exposure);
  const draw = high && setDraw && createHdrFinish(renderer, scene, camera, bloom);
  if (draw) setDraw(draw);
  return () => {
    if (draw) setDraw(null);
    restore();
  };
}
