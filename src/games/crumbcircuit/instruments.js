import * as T from "three";
import * as art from "./race-dials.js";
import { LIGHTS } from "./sim.js";
import { paintSurface } from "./surfaces.js";

// A viewport-local instrument cluster. A horizontal or vertical split gets
// a full readout per driver. The shell still owns all controls and navigation.
export function instruments(renderer, race, options) {
  if (!renderer?.isWebGLRenderer || typeof document === "undefined")
    return { panel() {}, draw() {}, dispose() {} };
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(0, 1, 1, 0, 0.1, 10);
  camera.position.z = 2;
  const geometry = new T.PlaneGeometry(1, 1);
  const screens = [];
  const still = options.reducedMotion;
  const paints = options.paint ?? ["#fc563b", "#23c1cb"];
  // Each sheet is drawn at the size it has on screen, so print stays crisp.
  function screen(w, h) {
    const map = paintSurface(2, 2, () => {});
    map.generateMipmaps = false;
    map.minFilter = T.LinearFilter;
    const material = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.renderOrder = screens.length;
    mesh.visible = false;
    scene.add(mesh);
    const ctx = map.image.getContext("2d");
    let scale = 0;
    function place(x, y, width, height = (width * h) / w, grow = 1) {
      mesh.visible = true;
      const r = renderer.getPixelRatio(),
        snap = (v) => Math.round(v * r) / r;
      x = snap(x);
      y = snap(y);
      mesh.scale.set(snap(width) * grow, snap(height) * grow, 1);
      mesh.position.set(x + snap(width) / 2, y + snap(height) / 2, 0);
    }
    // Ask for the printed width first. Quarter steps keep a resize rare.
    function fit(width) {
      const want = Math.min(3, Math.max(0.5, Math.ceil((4 * width * Math.min(2, globalThis.devicePixelRatio || 1)) / w) / 4));
      if (want === scale) return panel;
      scale = want;
      map.dispose();
      map.image.width = Math.ceil(w * scale);
      map.image.height = Math.ceil(h * scale);
      mesh.name = "";
      return panel;
    }
    function refresh(key, fn) {
      if (mesh.name === key) return;
      mesh.name = key;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, map.image.width, map.image.height);
      ctx.scale(scale, scale);
      fn(ctx);
      map.needsUpdate = true;
      // Upload before the world pass so a Canvas copy never interrupts
      // the full-resolution colour resolve between the lens and the dials.
      renderer.initTexture(map);
    }
    const panel = { place, fit, refresh, mesh, map };
    screens.push(panel);
    return panel;
  }
  const two = options.coopMode === "local2p" || options.mode === "botvbot";
  const felt = screen(160, 136);
  const pins = two ? [] : Array.from({ length: 6 }, () => screen(24, 24));
  const gauges = [0, 1].map(() => ({
    tail: screen(226, 150),
    dial: screen(150, 150),
    counter: screen(92, 46),
    needle: screen(30, 128),
    shown: 0,
    tick: 0,
  }));
  const countdown = [screen(300, 92), screen(300, 92)];
  const calls = [screen(art.CALL.w, art.CALL.h), screen(art.CALL.w, art.CALL.h)];
  const said = [{}, {}];
  const desktop = window.matchMedia?.("(pointer:fine) and (min-width:1020px)");
  const tags = race.two ? [screen(70, 58), screen(70, 58)] : [];
  const tip = new T.Vector3();
  const vp = new T.Vector4();
  // Fit whichever course this is onto the felt.
  const track = race.track,
    path = new Path2D(),
    points = Array.from({ length: 175 }, (_, i) => {
      const { x, z } = track.sample((track.length * i) / 175);
      return { x, z };
    });
  const span = (key) => [Math.min(...points.map((p) => p[key])), Math.max(...points.map((p) => p[key]))];
  const [x0, x1] = span("x"),
    [z0, z1] = span("z"),
    zoom = Math.min(112 / (x1 - x0), 88 / (z1 - z0));
  const onFelt = (p) => ({ x: 80 + (p.x - (x0 + x1) / 2) * zoom, y: 65 + (p.z - (z0 + z1) / 2) * zoom });
  for (const p of points) {
    const q = onFelt(p);
    path.lineTo(q.x, q.y);
  }
  path.closePath();
  const line = onFelt(points[0]),
    next = onFelt(points[2]);
  const start = { ...line, a: Math.atan2(next.y - line.y, next.x - line.x) };

  function speedo(slot, c, x, y, size) {
    const g = gauges[slot],
      k = size / 300,
      paint = paints[slot] ?? paints[0];
    const before = race.tick < LIGHTS;
    const speed = before || c.finishAt ? 0 : c.speed * 3.6;
    art.tail(g.tail.fit(226 * k), c, race.tick, two, paint);
    g.tail.place(x + 74 * k, y, 226 * k);
    g.dial.fit(150 * k).refresh(paint, (ctx) => art.dialFace(ctx, paint));
    g.dial.place(x, y, 150 * k);
    art.counter(g.counter.fit(92 * k), Math.round(speed));
    g.counter.place(x + 29 * k, y + 13 * k, 92 * k);
    g.needle.fit(30 * k).refresh("needle", art.needle);
    g.needle.place(x + 60 * k, y + 11 * k, 30 * k);
    // A light spring, like a real tin needle. It follows the clock of the race.
    const steps = Math.min(30, Math.max(0, race.tick - g.tick));
    g.tick = race.tick;
    g.shown += (speed - g.shown) * (still ? 1 : 1 - 0.8 ** steps);
    const buzz = !still && c.boost > 0 ? Math.sin(race.tick * 1.9) * 1.1 : 0;
    g.needle.mesh.rotation.z = art.turn(g.shown + buzz);
  }
  function panel(slot, view, other) {
    if (race.ended || !race.tick) return;
    const c = race.cars[slot],
      t = race.tick - LIGHTS;
    renderer.getViewport(vp);
    const w = vp.z,
      h = vp.w;
    camera.right = w;
    camera.top = h;
    camera.updateProjectionMatrix();
    const small = w < 600 || h < 435;
    const stacked = two && vp.x === 0 && (vp.y !== 0 || Math.abs(w - renderer.domElement.clientWidth) < 2);
    const size = two
      ? Math.min(236, Math.max(130, w * 0.44), h * 0.6)
      : Math.min(290, Math.max(w < 700 ? 168 : 200, w * 0.2), h * (h < 501 ? 0.44 : 0.56));
    const tall = size / 2;
    for (const s of screens) s.mesh.visible = false;
    const bottomLeft = desktop?.matches || options.device?.() === "gamepad";
    // Line up with the shell's own margins.
    const edge = Math.min(42, Math.max(14, renderer.domElement.clientWidth * 0.025));
    let x = edge - 4,
      y;
    // The rosette's tails hang below the bar when the dial sits under it.
    const hang = two || bottomLeft ? 0 : h < 501 ? 6 : 26;
    const topBar = w <= 710 && !two ? (h < 443 ? 66 : 106) : Math.min(98, 76 + w * 0.012);
    if (two) {
      // Top and bottom seat HUDs face the divider. In a narrow vertical
      // split put the dials below the toolbar on their own side.
      if (stacked) {
        y = slot === 0 ? 8 : h - tall - 8;
        if (slot === 0) x = w - size - edge + 4;
      } else {
        if (slot) x = w - size - edge + 4;
        y = h - tall - (h < 460 ? 64 : topBar);
      }
    } else {
      y = bottomLeft ? 18 : h - tall - topBar - (w > 710 ? hang : 0) + 4;
    }
    x = Math.max(3, Math.min(x, w - size - 3));
    y = Math.max(4, y);
    speedo(slot, c, x, y, size);
    if (!two && w >= 820 && h >= 500) {
      const d = Math.min(w * 0.15, 168),
        left = w - d - edge + 4,
        foot = options.device?.() === "gamepad" ? 20 : desktop?.matches ? 86 : 170,
        k = d / 160;
      felt.fit(d).refresh("felt", (ctx) => art.patch(ctx, 160, 136, path, start));
      felt.place(left, foot, d);
      race.cars.forEach((p, i) => {
        const q = onFelt(track.sample(p.distance)),
          mine = p === c,
          s = (mine ? 25 : 16) * k,
          colour = mine || (race.two && i < 2) ? (paints[i] ?? "#fff6de") : "#8d86a8";
        pins[i].fit(s).refresh(colour, (ctx) => art.pin(ctx, colour));
        pins[i].mesh.renderOrder = mine ? 90 : 60 + i;
        pins[i].place(left + q.x * k - s / 2, foot + (136 - q.y) * k - s / 2, s);
      });
    }
    let sign = null;
    const margin = stacked
      ? slot === 1
        ? 9
        : w < 711
          ? 110
          : topBar
      : two
        ? Math.max(66, Math.min(90, h * 0.16 + 10))
        : topBar;
    const narrow = !two && !bottomLeft && w < 995;
    const sideCall = (d) =>
      two && !stacked
        ? slot === 0
          ? w - d - 9
          : 9
        : (stacked && slot === 1) || narrow
          ? w - d - 9
          : (w - d) / 2;
    const safeWidth =
      (two && !stacked) || (stacked && slot === 1) || narrow ? Math.max(100, w - size - 24) : w;
    if (t < (c.launch > 0 && c.launch <= 48 ? 41 : 23) && !c.finishAt) {
      const d = Math.min(w * (two ? 0.44 : 0.56), h * 0.6, 262, safeWidth);
      const plate = countdown[slot];
      art.lights(plate.fit(d), t, c, options.isTouch && (!two || slot === 0));
      plate.place(sideCall(d), h - margin - d * 0.307, d, undefined, pop(slot, "lights" + Math.ceil(-t / 48)));
    } else {
      const call = art.raceCall(c, race.tick);
      if (call) {
        // One letter size for every message in this view.
        const cap = Math.min(28, Math.max(16, 13 + Math.min(w, h * 1.6) * 0.0105));
        // The gauge shares this height only when it hangs from the same edge.
        const beneath = h - y - tall,
          level = y + tall > h * 0.5 && beneath < margin + cap * 4,
          onLeft = x + size / 2 < w / 2;
        const from = level && onLeft ? x + size + 7 : 8,
          to = level && !onLeft ? x - 7 : w - 8;
        const shape = art.callShape(call[0], c.combo, cap, to - from, w - 16);
        const unit = shape.cap / art.CALL.cap,
          wide = shape.wide * shape.cap,
          deep = (shape.lines.length - 1) * 1.72 * shape.cap + shape.cap * 2.3;
        // As near the middle of the view as the gauge allows.
        const middle = shape.under ? w / 2 : Math.min(to - wide / 2, Math.max(from + wide / 2, w / 2));
        const top = shape.under && level ? h - y + 6 : margin;
        const plate = calls[slot];
        sign = [middle - wide / 2, middle + wide / 2, h - top - deep, h - top];
        art.callout(plate.fit(art.CALL.w * unit), call, shape, c.combo);
        plate.place(middle - (art.CALL.w * unit) / 2, h - top - deep / 2 - (art.CALL.h * unit) / 2, art.CALL.w * unit, undefined, pop(slot, call[0] + c.combo));
      } else said[slot].key = "";
    }
    // Only the other human gets a roof tag. It tracks the actual rendered
    // body, including jumps, through the current camera and scissor.
    if (race.two && other?.visible && view) {
      tip.copy(other.position);
      tip.y += 1.88;
      const distance = tip.distanceTo(view.position);
      tip.project(view);
      const left = w * (1 + tip.x) * 0.5,
        bottom = h * (1 + tip.y) * 0.5;
      if (
        distance < 51 &&
        tip.z < 1 &&
        tip.z > 0 &&
        left > 19 &&
        left < w - 19 &&
        bottom > h * 0.25 &&
        bottom < h * 0.81
      ) {
        const tag = tags[1 - slot];
        const d = Math.min(small ? 40 : 52, Math.max(32, 54 - distance * 0.55));
        // It never covers the driver's own gauge or message.
        const covers = (b) => b && left + d / 2 > b[0] && left - d / 2 < b[1] && bottom + d * 0.83 > b[2] && bottom < b[3];
        if (!covers([x, x + size, y, y + tall]) && !covers(sign)) {
          art.pennant(tag.fit(52), 1 - slot, paints[1 - slot]);
          tag.place(left - d / 2, bottom, d);
        }
      }
    }
  }
  // Stickers land with a small slap.
  function pop(slot, key) {
    const last = said[slot];
    if (last.key !== key) {
      last.key = key;
      last.at = race.tick;
    }
    const left = Math.max(0, 1 - (race.tick - last.at) / 8);
    return still ? 1 : 1 + 0.16 * left * left;
  }
  function draw() {
    if (race.ended || !race.tick) return;
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.render(scene, camera);
    } finally {
      renderer.autoClear = auto;
    }
  }
  return {
    panel,
    draw,
    prepare() {
      renderer.compile?.(scene, camera);
    },
    dispose() {
      for (const s of screens) {
        s.map.dispose();
        s.mesh.material.dispose();
      }
      geometry.dispose();
      scene.clear();
    },
  };
}
