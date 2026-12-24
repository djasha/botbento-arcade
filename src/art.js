import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export function offline() {
  if (typeof document === "undefined" || typeof window === "undefined" || typeof document.querySelector !== "function") return true;
  const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
  return !!policy?.content.includes("connect-src 'none'");
}

let worker, sequence = 0;
const pending = new Map();
const decoder = {
  supported: true, ready: Promise.resolve(),
  decodeGltfBufferAsync(...args) {
    if (!worker) {
      worker = new Worker(new URL("./mesh-decoder.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data: { id, bytes, error } }) => {
        const job = pending.get(id);
        pending.delete(id);
        if (error) job.reject(new Error(error));
        else job.resolve(bytes);
      };
      worker.onerror = () => {
        for (const job of pending.values()) job.reject(new Error("Mesh decoder unavailable"));
        pending.clear();
        worker.terminate();
        worker = null;
      };
    }
    return new Promise((resolve, reject) => {
      const id = sequence++;
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, args });
    });
  },
};

// Texture clones share a Source but Three checks the individual handle version
// before uploading. Track only live clones until their full map arrives.
const waiting = new WeakMap();
export function copyTexture(original) {
  const copy = original.clone(), handles = waiting.get(original.source);
  if (handles) {
    handles.add(copy);
    copy.addEventListener("dispose", () => handles.delete(copy));
  }
  return copy;
}

export function detailQueue(nextFrame = requestAnimationFrame) {
  const tasks = [];
  let started;
  return {
    add(task) { tasks.push(task); },
    start() {
      return started ??= (async () => {
        // Bound concurrent decodes and spread texture uploads across frames.
        let upload = Promise.resolve();
        async function consume() {
          while (tasks.length) {
            try {
              const apply = await tasks.shift()();
              if (apply) await (upload = upload.then(() => new Promise(nextFrame)).then(apply).catch(() => {}));
            } catch { /* Keep the preview if this optional file is missing. */ }
          }
        }
        await Promise.all([consume(), consume(), consume()]);
      })();
    },
  };
}

export function artPack(id) {
  const url = name => new URL(id + name + "?v=" + __ART_VERSION__, document.baseURI).href;
  const images = new THREE.TextureLoader(), loader = new GLTFLoader().setMeshoptDecoder(decoder);
  const model = name => loader.loadAsync(url(name + ".glb"));
  const details = detailQueue(), textures = {}, props = {};
  const image = async (name, color = true) => {
    const t = await images.loadAsync(url(name + ".webp"));
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  // The atlas has four 128px tiles per row, sorted by diffuse filename.
  async function surfaces(names, essential, anisotropy = 8) {
    const colors = names.filter(n => n.endsWith("_diff") || n === "trees").sort();
    const atlas = colors.some(n => !essential.includes(n)) ? image("tex/preview") : null;
    await Promise.all(names.map(async name => {
      const index = colors.indexOf(name), path = "tex/" + name;
      let t;
      if (essential.includes(name)) t = await image(path, index >= 0);
      else {
        const tile = document.createElement("canvas");
        tile.width = tile.height = index >= 0 ? 128 : 1;
        const ctx = tile.getContext("2d");
        if (index >= 0) ctx.drawImage((await atlas).image, index % 4 * 128, Math.floor(index / 4) * 128, 128, 128, 0, 0, 128, 128);
        else {
          ctx.fillStyle = name.endsWith("_nor") ? "#8080ff" : name.endsWith("_arm") ? "#ffbe00" : "#cccccc";
          ctx.fillRect(0, 0, 1, 1);
        }
        t = new THREE.Texture(tile);
        t.needsUpdate = true;
        if (index >= 0) t.colorSpace = THREE.SRGBColorSpace;
        const handles = new Set([t]);
        waiting.set(t.source, handles);
        details.add(async () => {
          const full = await image(path, index >= 0);
          await full.image.decode();
          return () => {
            // WebGL immutable storage cannot be resized by a sub-image upload.
            waiting.delete(t.source);
            for (const handle of handles) {
              handle.dispose();
              handle.source = full.source;
              handle.needsUpdate = true;
            }
            handles.clear();
          };
        });
      }
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = anisotropy;
      textures[name] = t;
    }));
  }
  return { url, image, model, textures, props, surfaces, details };
}
