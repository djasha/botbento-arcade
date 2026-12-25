import { Vector2 } from "three";

const size = new Vector2();

// Detect only known CPU rasterizers. Missing or masked WebGL data leaves the
// user's graphics settings alone. This hint never leaves the device.
export function softwareRenderer(renderer) {
  try {
    const gl=renderer.getContext(), info=gl.getExtension("WEBGL_debug_renderer_info");
    return !!info && /SwiftShader|llvmpipe|softpipe|Microsoft Basic Render Driver/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  } catch { return false; }
}

// Bound the actual drawing buffer, including games with their own post pass.
// The HUD, controls, and camera keep the full CSS viewport.
export function renderRatio(ratio, width, height, software, preset, scale = 1) {
  if (!software || (preset && preset !== "auto")) return ratio;
  return Math.min(ratio, scale * Math.sqrt(128000 / (width * height)));
}

// WebGLRenderer.setPixelRatio also calls setSize. Updating both in one pass
// avoids allocating an intermediate surface with the old window dimensions.
export function resizeBuffer(renderer, width, height, ratio) {
  renderer.getSize(size);
  if (size.x === width && size.y === height && renderer.getPixelRatio() === ratio) return;
  renderer.setDrawingBufferSize(width, height, ratio);
}

// A window can move between displays without its CSS box changing at all.
export function watchDensity(refresh, host = window) {
  let query, ratio, next = 0;
  function arm() {
    ratio = host.devicePixelRatio || 1;
    query = host.matchMedia(`(resolution: ${ratio}dppx)`);
    query.addEventListener("change", changed);
  }
  function changed() {
    if (!query || (host.devicePixelRatio || 1) === ratio) return;
    query.removeEventListener("change", changed);
    arm();
    refresh();
  }
  arm();
  return {
    // Some Chromium hosts defer resolution events until the next CSS resize.
    // Reconcile in an existing frame, with no background timer or layout read.
    check(now) {
      if (now < next) return;
      next = now + 400;
      changed();
    },
    dispose() {
      query?.removeEventListener("change", changed);
      query = null;
    },
  };
}
