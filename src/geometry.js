import { BufferGeometry, BufferAttribute } from "three";

import { mapGeometry } from "./geometry-map.js";

export async function prepareGeometry(id, install) {
  if (typeof Worker === "undefined") return;
  let worker;
  try {
    worker = new Worker(new URL("./geometry.worker.js", import.meta.url), { type: "module" });
    const result = await new Promise((resolve, reject) => {
      worker.onmessage = e => resolve(e.data);
      worker.onerror = reject;
      worker.postMessage(id);
    });
    if (id === "clouds") return install(result);
    install(mapGeometry(result, ({ index, attributes, name }) => {
      const g = new BufferGeometry();
      g.name = name;
      if (index) g.setIndex(new BufferAttribute(index, 1));
      for (const [key, a] of Object.entries(attributes)) g.setAttribute(key, new BufferAttribute(a.array, a.itemSize, a.normalized));
      return g;
    }));
  } catch { /* The synchronous builder remains available without workers. */ }
  finally { worker?.terminate(); }
}
