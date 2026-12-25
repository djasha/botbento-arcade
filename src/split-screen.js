import { Color } from "three";
import { getSettings, onSettingsChange } from "./settings.js";

// Install the returned function directly with stage.setDraw(draw). Orientation
// names describe the divider. Three takes CSS units and applies DPR internally.
export function createSplitScreen({
  renderer, scene, camera1, camera2, orientation = "auto",
  dividerColor = "#111624", dividerPx = 4, onBeforePass, postPass,
}) {
  const cameras = [camera1, camera2];
  const previous = new Color(), divider = new Color(dividerColor);
  let width = 1, height = 1, ratio = 1, split = true, active = 0;
  let vertical, first, second, gap, offset;
  function resize(w, h, dpr = 1) {
    draw.needsResize = false;
    width = Math.max(1, w);
    height = Math.max(1, h);
    ratio = dpr > 0 ? dpr : 1;
    const layout = orientation === "auto" ? getSettings().splitLayout : orientation;
    vertical = layout === "auto" ? width >= height : layout === "vertical";
    // Partition the drawing buffer in whole pixels, including odd sizes and
    // fractional DPR. Keep P1 on the top when the WebGL origin is bottom-left.
    const size = Math.max(2, Math.floor((vertical ? width : height) * ratio));
    const line = Math.min(size - 2, Math.max(0, Math.round(dividerPx * ratio)));
    const half = Math.floor((size - line) / 2);
    first = half / ratio;
    second = (size - line - half) / ratio;
    gap = line / ratio;
    offset = (vertical ? first : second) + gap;
    camera1.aspect = !split ? width / height : vertical ? first / height : width / first;
    camera2.aspect = !split ? width / height : vertical ? second / height : width / second;
    camera1.updateProjectionMatrix();
    camera2.updateProjectionMatrix();
  }
  function restore() {
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
  }
  function pass(slot, x, y, w, h) {
    const camera = cameras[slot];
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    onBeforePass?.(slot, camera);
    renderer.render(scene, camera);
    postPass?.(slot, camera);
  }
  function draw() {
    if (!split) {
      renderer.setScissorTest(false);
      pass(active, 0, 0, width, height);
      return;
    }
    renderer.setScissorTest(true);
    try {
      if (vertical) {
        pass(0, 0, 0, first, height);
        pass(1, offset, 0, second, height);
      } else {
        pass(0, 0, offset, width, first);
        pass(1, 0, 0, width, second);
      }
      if (gap && renderer.getClearColor) {
        if (vertical) renderer.setScissor(first, 0, gap, height);
        else renderer.setScissor(0, second, width, gap);
        renderer.getClearColor(previous);
        const alpha = renderer.getClearAlpha?.() ?? 1;
        renderer.setClearColor(divider, 1);
        try { renderer.clear(true, false, false); }
        finally { renderer.setClearColor(previous, alpha); }
      }
    } finally { restore(); }
  }
  draw.resize = resize;
  const unsubscribe = onSettingsChange((next, previous) => {
    if (orientation === "auto" && next.splitLayout !== previous.splitLayout) resize(width, height, ratio);
  });
  draw.setSplit = (enabled, activeSlot = 0) => {
    active = activeSlot === 1 ? 1 : 0;
    if (split === Boolean(enabled)) return;
    split = Boolean(enabled);
    resize(width, height, ratio);
    // The stage owns buffer allocation. Refresh its pixel budget once, right
    // before the first frame of this layout, even when the CSS size is stable.
    draw.needsResize = true;
  };
  draw.pixelRatio = (scale = 1, share = 1) => {
    const canvas = renderer.domElement;
    const area = (canvas?.clientWidth || width) * (canvas?.clientHeight || height);
    // Leave headroom for the second scene traversal and two shadow passes.
    return scale * share * Math.min(globalThis.devicePixelRatio || 1, split ? 1.35 : 1.7,
      Math.sqrt((split ? 2_000_000 : 3_200_000) / area));
  };
  draw.dispose = () => {
    unsubscribe();
    restore();
    split = false;
    resize(width, height, ratio);
  };
  draw.draw = draw;
  return draw;
}
