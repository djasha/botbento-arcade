// Three's decoder includes its own WASM. Only this same-origin worker needs it.
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

self.onmessage = async ({ data: { id, args } }) => {
  try {
    const bytes = await MeshoptDecoder.decodeGltfBufferAsync(...args);
    self.postMessage({ id, bytes }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
