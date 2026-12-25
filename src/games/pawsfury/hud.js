import * as T from "three";
import { upload } from "./vfx.js";
import { styleRanks } from "./sim.js";

const INK = 0x1a1436;
// Floating health, Fury, rescue and stock indicators. No canvas or DOM dependency.
export function indicators(root) {
  const m = new T.InstancedMesh(new T.PlaneGeometry(), // Sorted with the glows and drawn after them, so no beam can wash a bar out.
    new T.MeshBasicMaterial({ depthTest: false, depthWrite: false, fog: false, transparent: true }), 160);
  const tmp = new T.Object3D(),
    color = new T.Color();
  // Allocate tints before the shader compiles.
  m.setColorAt(0, color.setHex(0xffffff));
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.instanceColor.setUsage(T.DynamicDrawUsage);
  m.frustumCulled = false;
  m.renderOrder = 20;
  root.add(m);
  let count = 0,
    camera,
    ox = 0,
    oy = 0,
    oz = 0,
    clock = 0;
  let thickness = 1;
  function pixel(x, dy, width, height, tint) {
    if (width <= 0 || count >= m.instanceMatrix.count) return;
    tmp.position.set(x, dy * thickness, 0).applyQuaternion(camera.quaternion);
    tmp.position.x += ox;
    tmp.position.y += oy;
    tmp.position.z += oz;
    tmp.quaternion.copy(camera.quaternion);
    tmp.scale.set(width, height * thickness, 1);
    tmp.updateMatrix();
    m.setMatrixAt(count, tmp.matrix);
    m.setColorAt(count++, color.setHex(tint));
  }
  return function draw(view, state, ready, actors, dt = 0, barScale = 1) {
    m.visible = !ready;
    if (ready) return;
    camera = view;
    thickness = barScale;
    count = 0;
    clock += dt;
    for (let n = 0; n < actors.length; n++) {
      const a = actors[n];
      if (a.respawn) continue;
      const player = a.id < 2,
        boss = a.kind === "tanuki";
      const w = boss ? 3.85 : player ? 1.97 : 1.12;
      ox = a.x;
      oy = a.y + (boss ? 4.19 : player ? 2.69 : 1.65) + state.tilt * a.x;
      oz = a.z;
      const tint = a.id === 0 ? 0xff6239 : a.id === 1 ? 0x2ffaff : 0xff2358;
      const down = a.hp <= 0,
        fraction = down ? a.revive / 60 : a.hp / a.max;
      // A pale strip shows what the last blows took, then drains to match.
      if (!(a.shown >= fraction) || down) a.shown = fraction;
      else a.shown += (fraction - a.shown) * (1 - Math.exp(-dt * 5));
      // Ink plate inside a pale keyline, so the bar reads on clouds, wood and neon alike.
      const tall = player ? 0.3 : boss ? 0.24 : 0.18,
        y = player ? 0.05 : 0,
        bar = player ? 0.13 : boss ? 0.15 : 0.1;
      if (player || boss) pixel(0, 0, w + 0.17, tall + 0.07, 0xfff4dc);
      pixel(0, 0, w + 0.1, tall, INK);
      const low = !down && fraction < 0.28 && player && Math.sin(clock * 11) > 0;
      pixel(((a.shown - 1) * w) / 2, y, w * a.shown, bar, 0xfff0c2);
      const hue = down ? 0x6dff86 : a.flash > 3 ? 0xffffff : low ? 0xff2e44 : tint;
      pixel(((fraction - 1) * w) / 2, y, w * fraction, bar, hue);
      // A lit top edge gives the fill some body.
      pixel(((fraction - 1) * w) / 2, y + bar * 0.31, w * fraction, bar * 0.24, down ? 0xd2ffd9 : a.id === 0 ? 0xffb494 : a.id === 1 ? 0xc4feff : 0xff8aa6);
      if (player) for (let i = 1; i < 4; i++) pixel((i / 4 - 0.5) * w, y, 0.018, bar, INK);
      if (boss) pixel(0.1 * w, 0, 0.045, tall, 0xfff4dc);
      if (player) {
        const full = a.fury === 100,
          k = a.fury / 100;
        pixel(0, -0.085, w, 0.07, 0x43305e);
        pixel(((k - 1) * w) / 2, -0.085, w * k, 0.07, full ? (Math.sin(clock * 14) > 0 ? 0xffffff : 0xffe04a) : k > 0.6 ? 0xffb21c : 0xf08a1e);
        for (let i = 0; i < (state.versus ? a.stocks : a.id + 1); i++) {
          pixel(-w / 2 + 0.077 + i * 0.2, 0.275, 0.17, 0.16, INK);
          pixel(-w / 2 + 0.077 + i * 0.2, 0.275, 0.12, 0.11, tint);
        }
      }
    }
    m.count = count;
    upload(m.instanceMatrix, count);
    upload(m.instanceColor, count);
  };
}

// One small panel per scoring side. Measure on entry or resize. The panel
// contents change only on a new hit, payout or expiry.
const rankInk = ["", "#58f6ff", "#a4ff63", "#ffdc43", "#ff719c"];
export function comboHud(canvas, versus, solo, reduced) {
  const host = canvas?.parentElement;
  if (!host) return;
  const doc = canvas.ownerDocument;
  function element(parent, css, label = "") {
    const node = doc.createElement("div");
    node.style.cssText = css;
    node.textContent = label;
    parent.append(node);
    return node;
  }
  const layer = element(host, "position:absolute;inset:0;pointer-events:none;z-index:1;overflow:hidden");
  // Share the measured play area with the camera. A controller can hide the
  // pad without resizing the canvas, and phone hints can wrap to two lines.
  const bounds = { height: 0, above: 0, below: 0 };
  const top = [...host.querySelectorAll("#stats,#progress,#rivals,#audio,#fav-game,#report-issue")];
  const bottom = [...host.querySelectorAll("#pad,#hint")];
  function measure() {
    const frame = canvas.getBoundingClientRect();
    let above = 0, below = 0;
    for (const node of top) {
      const box = node.getBoundingClientRect();
      if (box.height && box.top < frame.bottom) above = Math.max(above, box.bottom - frame.top);
    }
    for (const node of bottom) {
      const box = node.getBoundingClientRect();
      if (box.height && box.bottom > frame.top) below = Math.max(below, frame.bottom - box.top);
    }
    layer.style.setProperty("--combo-top", (above + 10) + "px");
    bounds.height = frame.height;
    bounds.above = above + (frame.width < frame.height ? 76 : 6);
    bounds.below = below + 6;
  }
  const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
  for (const node of [canvas, ...top, ...bottom]) watch?.observe(node);
  measure();
  function panel(i) {
    const side = i ? "right" : "left";
    const box = element(layer, `position:absolute;${side}:max(18px,var(--${side},3%));top:var(--combo-top);
      font:900 clamp(10px,min(1.1vw,2vh),16px)/1 system-ui,sans-serif;color:white;
      transform:skewX(-8deg);text-align:center;box-shadow:0 3px #160d32`);
    const badge = element(box, `display:flex;align-items:center;gap:.6em;padding:.35em .7em;
      background:#17102efa;border-left:.34em solid var(--rank);border-radius:.2em .75em .2em .2em`);
    const rank = element(badge, "color:var(--rank);font-size:2.6em;letter-spacing:-.08em;text-shadow:0 .06em #7a296e");
    const stack = element(badge, "text-align:left");
    element(stack, "font-size:.76em;letter-spacing:.08em;color:var(--rank)", (versus ? "P" + (i + 1) : solo ? "SOLO" : "TEAM") + " COMBO");
    const hits = element(stack, "font-size:1.7em;letter-spacing:-.04em");
    const ribbon = element(box, "padding:.34em .55em;background:#41fff3;color:#20103a;font-size:1.03em;letter-spacing:.02em");
    box.hidden = true;
    let lastHits = 0, lastNotice = 0, lastBonus = 0, pulse;
    return (s) => {
      const c = s.combos[i], bonus = c.bonus;
      const notice = s.volleyNotice ? s.volleys : 0;
      const n = bonus ? 0 : c.hits;
      if (lastHits === n && lastNotice === notice && lastBonus === bonus) return;
      lastHits = n;
      lastNotice = notice;
      lastBonus = bonus;
      box.hidden = !(c.rank || bonus || notice);
      if (box.hidden) return;
      const grade = bonus ? c.best : c.rank;
      badge.style.display = grade ? "flex" : "none";
      badge.style.setProperty("--rank", rankInk[grade]);
      rank.textContent = styleRanks[grade];
      hits.textContent = bonus ? "+" + bonus : n + " HIT!";
      ribbon.hidden = !(notice || bonus);
      ribbon.textContent = notice ? "TEAM VOLLEY ×" + s.rally + "!" : "STYLE BONUS";
      if (!reduced && (n || bonus)) {
        pulse?.cancel();
        pulse = box.animate?.([{ scale: "1.1", rotate: "-2deg" }, { scale: "1", rotate: "0deg" }], { duration: 170, easing: "ease-out" });
      }
    };
  }
  const panels = versus ? [panel(0), panel(1)] : [panel(0)];
  return {
    bounds,
    draw(s, play) {
      if (layer.hidden === play) { layer.hidden = !play; if (play) measure(); }
      if (play) for (const update of panels) update(s);
    },
    dispose() { watch?.disconnect(); layer.remove(); },
  };
}
