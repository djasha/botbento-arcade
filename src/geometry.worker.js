import { cloudAtlas } from "./games/wreckforge/fx.js";
import { vehicleParts } from "./games/ironroad/vehicle-mesh.js";
import { carGeometry } from "./games/apexgt/car-mesh.js";
import { landGeometry } from "./games/apexgt/world.js";
import { canyonGeometry } from "./games/ironroad/canyon.js";
import { mapGeometry } from "./geometry-map.js";

self.onmessage = ({ data }) => {
  if (data === "clouds") {
    const atlas = cloudAtlas();
    self.postMessage(atlas, [atlas.data.buffer]);
    return;
  }
  const parts = data === "ironroad" ? vehicleParts()
    : data === "apexgt" ? [carGeometry(false), carGeometry(true)]
    : data.startsWith("land") ? landGeometry(data === "land")
    : canyonGeometry(data === "canyon" ? 1 : 1.9);
  const buffers = new Set();
  const payload = mapGeometry(parts, g => {
    if (g.index) buffers.add(g.index.array.buffer);
    for (const a of Object.values(g.attributes)) buffers.add(a.array.buffer);
    return { index: g.index?.array, attributes: g.attributes, name: g.name };
  });
  self.postMessage(payload, [...buffers]);
};
