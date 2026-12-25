// The storybook layer over the picture: chapter cards, one subtitle line, name
// tags and a pointer to a friend who is off screen. It never takes input, never
// covers the shell's own hint, and does nothing at all where there is no DOM.
import { meta } from "./meta.js";

const nothing = { event() {}, render() {}, reset() {}, dispose() {} };
const STYLE = `
:host{position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden;contain:strict;color:#fffaf0;font-family:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif}
:host([hidden]){display:none}
div{position:absolute;opacity:0;transition:opacity .45s ease,translate .6s cubic-bezier(.2,.8,.2,1)}
.on{opacity:1}
#card{left:50%;top:max(19%,var(--safe-top));translate:-50% 14px;width:min(92vw,720px);text-align:center;transition-duration:1.1s}
#card.on{translate:-50% 0}
#card:before{content:"";position:absolute;inset:-46px -30px;background:radial-gradient(closest-side,#0b1a1c8c,#0b1a1c00);z-index:-1}
#card small{display:block;font-size:clamp(13px,1.5vw,18px);letter-spacing:.04em;font-style:italic;text-shadow:0 1px 3px #051214}
#card b{display:block;font-weight:500;font-size:clamp(32px,5.6vw,66px);line-height:1.08;letter-spacing:-.015em;text-shadow:0 2px 22px #06141699}
#card svg{display:block;width:min(260px,52vw);margin:12px auto 0}
#say{left:50%;bottom:var(--safe-bottom);box-sizing:border-box;translate:-50% 6px;width:max-content;max-width:min(88vw,640px);padding:9px 20px 10px;border-radius:18px;background:#0b181cb0;font-size:clamp(16px,1.55vw,20px);line-height:1.36;text-align:center;text-wrap:balance}
#say.on{translate:-50% 0}
#say i{display:block;font-size:.76em;opacity:.8}
#relics{left:50%;top:var(--safe-top);translate:-50% 0;display:flex;gap:7px;padding:0 6px;border-radius:13px;background:#0b181c90;color:#fffaf0d9;filter:drop-shadow(0 1px 3px #0b181cb0)}
#relics svg{width:16px;height:21px;transition:color .5s,scale .5s cubic-bezier(.3,2.2,.5,1)}
#relics .fire{fill:#ffca55;opacity:0;transition:opacity .6s}
#relics .got{color:#ffd776;scale:1.14}
#relics .got .fire{opacity:1}
#lit{left:50%;top:calc(var(--safe-top) + 30px);translate:-50% -6px;font-size:clamp(15px,1.4vw,18px);padding:7px 16px 8px 13px;border-radius:18px;background:#0b181cb0;white-space:nowrap}
#lit.on{translate:-50% 0}
#lit:before{content:"";display:inline-block;width:9px;height:9px;margin-right:9px;border-radius:50% 50% 50% 12%;rotate:-45deg;background:#ffb54a;box-shadow:0 0 12px 2px #ffa63a}
.tag{left:0;top:0;transition:opacity .5s;font-size:15px;line-height:1;white-space:nowrap;text-shadow:0 1px 3px #051214,0 0 12px #051214}
.tag span{display:block;translate:-50% -100%;padding-bottom:7px}
#mate{left:0;top:0;width:52px;height:52px;margin:-26px 0 0 -26px;transition:opacity .25s}
#mate svg{position:absolute;inset:0;overflow:visible}
#active{right:calc(50% + 44px);top:var(--safe-top);background:#0b181cbd;border-radius:13px;padding:0 10px;font:bold 13px/22px system-ui;white-space:nowrap}
@media(max-width:720px),(max-height:510px){
  #say{font-size:15px;padding:6px 12px;max-width:min(88vw,540px)}
  #card{top:max(16%,var(--safe-top));width:calc(100% - 128px)}
  #card b{font-size:clamp(25px,5vw,32px)}
  #card svg{margin-top:5px}
}
@media(max-height:510px){#say{font-size:14px}#card svg{display:none}}
#say.seam{bottom:calc(50% - 20px)}
@media(prefers-reduced-motion:reduce){div{transition:opacity .2s}#relics svg,#relics .fire{transition:none}#card,#card.on,#say,#say.on,#lit,#lit.on{translate:-50% 0}}`;
const FLOURISH = `<svg viewBox="0 0 260 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><path d="M4 8h92m68 0h92"/><path d="M112 8c5-8 12-8 18 0 6 8 13 8 18 0" stroke="#7ff0dc"/><path d="M112 8c5 8 12 8 18 0 6-8 13-8 18 0" stroke="#ffb54a"/></svg>`;
const LANTERN = `<svg viewBox="0 0 20 26" aria-hidden="true"><path d="M7 5a3 3 0 0 1 6 0M5 7h10M4 22h12M6 7 4.5 12 6 22M14 7l1.5 5L14 22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path class="fire" d="M10 9.5c2.7 3 3.3 4.7 3.3 6.3a3.3 3.3 0 0 1-6.6 0c0-1.6.6-3.3 3.3-6.3z"/></svg>`;
const HUES = ["#ffa63a", "#46e3cd"], NAMES = meta.coop.characters.map(c => c.name.split(" ")[0]);

export function createHud({ canvas, mode, swap = 0 }) {
  const parent = canvas?.parentElement;
  if (!parent || typeof parent.append !== "function" || typeof document === "undefined") return nothing;
  const host = document.createElement("div"); host.dataset.mosslight = "";
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = `<style>${STYLE}</style><div id="card"><small></small><b></b>${FLOURISH}</div><div id="lit"></div><div id="active"></div><div id="relics" role="img">${LANTERN.repeat(3)}</div>
<div class="tag"><span></span></div><div class="tag"><span></span></div>
<div id="mate"><svg viewBox="-26 -26 52 52" aria-hidden="true"><g><path d="M25 0 13-8v16z"/></g><circle r="14" fill="#0b181cd9" stroke-width="2"/><circle r="6.5"/></svg></div>
<div id="say" role="status" aria-live="polite"></div>`;
  parent.append(host);
  const $ = q => ui.querySelector(q), card = $("#card"), active = $("#active"), lit = $("#lit"), line = $("#say"), mate = $("#mate"), arrow = mate.querySelector("g"), rings = mate.querySelectorAll("circle"), tags = [...ui.querySelectorAll(".tag")], relics = $("#relics"), lamps = [...relics.children];
  // The page is only touched when something changed: a steady frame writes nothing.
  const last = new Map(), fresh = (key, value) => last.get(key) !== value && Boolean(last.set(key, value));
  const set = (el, on) => { if (fresh(el, on)) el.classList.toggle("on", on); };
  let story = -1, cardFor = 0, litFor = 0, tagsFor = 0, width = 1, height = 1;

  // The shell can move its pad, wrap a hint or letterbox a split view.
  // Recompute only on layout changes, outside the steady presentation loop.
  const top = [...parent.querySelectorAll("#stats,#progress,#rivals")];
  const bottom = [...parent.querySelectorAll("#pad,#hint")];
  let upper = 0, lower = 0, subtitle = 0;
  const size = () => {
    const frame = canvas.getBoundingClientRect();
    subtitle = line.offsetHeight;
    width = frame.width || 1; height = frame.height || 1;
    upper = 10; lower = height - 12;
    for (const node of top) {
      const box = node.getBoundingClientRect();
      if (box.height && box.top < frame.bottom) upper = Math.max(upper, box.bottom - frame.top + 9);
    }
    for (const node of bottom) {
      const box = node.getBoundingClientRect();
      if (box.height && box.bottom > frame.top) lower = Math.min(lower, box.top - frame.top - 10);
    }
    if (fresh("upper", upper)) host.style.setProperty("--safe-top", upper + "px");
    if (fresh("bottom", height - lower)) host.style.setProperty("--safe-bottom", height - lower + "px");
  };
  const watch = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
  for (const node of [canvas, line, ...top, ...bottom]) watch?.observe(node);
  size();
  tags.forEach((t, i) => { t.style.color = i ? "#b9fff3" : "#ffd9a3"; });
  const spots = new Map([...tags, mate].map(el => [el, {}]));
  const place = (el, x, y) => { // to a quarter pixel
    const at = spots.get(el), qx = Math.round(x * 4) / 4, qy = Math.round(y * 4) / 4;
    if (at.x !== qx || at.y !== qy) { at.x = qx; at.y = qy; el.style.transform = `translate(${qx}px,${qy}px)`; }
  };

  function title(def) { card.querySelector("small").textContent = def.numeral; card.querySelector("b").textContent = def.name; cardFor = 4.2; }
  return {
    event(e, sim) {
      if (e.kind === "chapter") title(sim.def);
      if (e.kind === "beat") { const b = sim.def.beats.find(b => b.id === e.id); if (b) { lit.textContent = b.name; litFor = 2.6; } }
      if (e.kind === "swap") tagsFor = 2.2;
    },
    render({ sim, heroes, state, view, dt, vector }) {
      const play = state === "play";
      if (fresh("play", play)) { host.hidden = !play; if (play) size(); }
      if (!play) return;
      cardFor -= dt; litFor -= dt; tagsFor -= dt;
      set(card, cardFor > 0); set(lit, litFor > 0 && cardFor <= 0);
      set(relics, cardFor <= 0);
      if (mode === "solo") {
        set(active, cardFor <= 0);
        if (fresh("active", view.local)) {
          active.textContent = NAMES[view.local] + " · you";
          active.style.color = view.local ? "#91fff1" : "#ffd9a3";
        }
      }
      let gold = 0;
      for (let i = 0; i < lamps.length; i++) { const got = Boolean(sim.relics[i]?.got); if (got) gold++; if (fresh(lamps[i], got)) lamps[i].classList.toggle("got", got); }
      if (fresh("gold", gold)) relics.setAttribute("aria-label", `Golden relics: ${gold} of ${lamps.length}`);
      const s = sim.story, on = Boolean(s?.text) && sim.tick < s.until;
      if (on && s.id !== story) { story = s.id; line.textContent = s.text; }
      set(line, on);
      const cut = !view.wide && view.split > .5;
      if (fresh("cut", cut)) line.classList.toggle("seam", cut);

      const floor = on && !cut ? lower - subtitle - 6 : lower;
      // Names over the lanterns for the first moments, while one camera shows both.
      const show = tagsFor > 0 && view.split < .01 && cardFor < 2.4;
      tags.forEach((t, i) => {
        const h = heroes[i];
        if (!show || h.down) { set(t, false); return; }
        const slot = i ^ swap, who = mode === "local2p" ? `${NAMES[i]} · P${slot + 1}` : i === view.local ? `${NAMES[i]} · you` : NAMES[i];
        if (fresh(t.firstChild, who)) t.firstChild.textContent = who;
        const p = view.project(h.x, h.y + 1.62, h.z, vector);
        const x = (p.x + 1) / 2 * width, y = (1 - p.y) / 2 * height;
        const visible = p.z < 1 && x > 42 && x < width - 42 && y > upper + 54 && y < floor;
        set(t, visible);
        if (visible) place(t, x, y);
      });

      // One camera per device: point to the friend when they leave the picture.
      let away = false;
      if (mode === "online2p" || mode === "solo") {
        const i = 1 - view.local, h = heroes[i], p = view.project(h.x, h.y + .7, h.z, vector), behind = p.z > 1;
        const x = behind ? -p.x : p.x, y = behind ? -Math.abs(p.y) - 1 : p.y;
        away = behind || Math.abs(x) > .97 || Math.abs(y) > .97;
        if (away) {
          const px = Math.max(-1, Math.min(1, x)), py = Math.max(-1, Math.min(1, y)), sx = (px + 1) / 2 * width, sy = (1 - py) / 2 * height;
          const cx = Math.max(44, Math.min(width - 44, sx)), cy = Math.max(upper + 54, Math.min(floor - 28, sy)), a = Math.atan2(-y * height, x * width);
          const turn = Math.round(a * 57.2958);
          place(mate, cx, cy);
          if (fresh(arrow, turn)) arrow.setAttribute("transform", `rotate(${turn})`);
          if (mate.dataset.hero !== String(i)) { mate.dataset.hero = i; arrow.setAttribute("fill", HUES[i]); rings[0].setAttribute("stroke", HUES[i]); rings[1].setAttribute("fill", HUES[i]); }
        }
      }
      set(mate, away);
    },
    reset(sim) { story = -1; litFor = 0; tagsFor = 7; if (sim) title(sim.def); for (const el of [lit, line, mate]) set(el, false); },
    dispose() { watch?.disconnect(); host.remove(); },
  };
}
