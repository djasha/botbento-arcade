// Like the mesh decoder, keep the WASM module out of the page and offline HTML.
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";

self.onmessage = async ({ data: jobs }) => {
  try {
    await MeshoptSimplifier.ready;
    const results = jobs.map(({ indices, positions, target, error, foliage }) => {
      // The olive trees have disconnected leaves. Collapse subpixel foliage as clusters.
      const [reduced] = foliage
        ? MeshoptSimplifier.simplifySloppy(indices, positions, 3, null, target, .03)
        : MeshoptSimplifier.simplify(indices, positions, 3, target, error);
      return reduced;
    });
    self.postMessage(results, results.map(array => array.buffer));
  } catch {
    // The original meshes are usable on a device without WebAssembly.
    self.postMessage(null);
  }
};
