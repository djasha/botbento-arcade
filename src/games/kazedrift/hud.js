import { CHEER, kmh, LIGHTS, raceClock } from "./sim.js";
import { vanAt } from "./course.js";

// Race dials for each view, drawn in the page so that type stays sharp. Nothing
// here feeds back into the simulation.
const styles = `
.stage.kz{--kz-ink:#131a36;--kz-hot:#ff7a59;--kz-sea:#7be8ff;--kz-sun:#ffd23e}
.stage.kz #stats,.stage.kz #progress,.stage.kz #hint{clip-path:inset(50%);opacity:0;pointer-events:none}
.stage.kz:not([data-device=touch]) #pad{display:none}
.stage.kz[data-mode=play]:has(.coop-rail){--rail:0px;--bottom:calc(env(safe-area-inset-bottom) + clamp(18px,3.2vw,42px));bottom:0}
.stage.kz[data-mode=play] .coop-rail{display:none}
.stage.kz[data-mode=play] .coop-rail:has(.sync){display:flex;inset:auto auto calc(env(safe-area-inset-bottom) + 14px) 50%;transform:translateX(-50%);height:auto;padding:5px 13px;border:0;border-radius:18px;background:#131a36b8}
.kz-hud{position:absolute;inset:0;pointer-events:none;color:#fff;font-family:"Avenir Next","Nunito Sans",Nunito,"Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums;transition:opacity .25s}
.stage.kz:not([data-mode=play]) .kz-hud{opacity:0;visibility:hidden}
.kz-view{position:absolute;inset:0;overflow:hidden}
.kz-hud[data-split=vertical] .kz-view{width:50%}.kz-hud[data-split=vertical] .kz-view[data-slot="1"]{left:50%}
.kz-hud[data-split=horizontal] .kz-view{height:50%}.kz-hud[data-split=horizontal] .kz-view[data-slot="1"]{top:50%}
.kz-view *{box-sizing:border-box}
.kz-type{font-weight:900;font-style:italic;letter-spacing:-.02em;-webkit-text-stroke:.16em var(--kz-ink);paint-order:stroke fill;text-shadow:0 .05em 0 var(--kz-ink),0 .12em .3em #0b102766}
.kz-clock{position:absolute;left:calc(var(--left) + 62px);top:var(--top);display:flex;flex-direction:column;gap:3px;align-items:flex-start}
.kz-clock b{font-size:clamp(27px,2.5vw,42px);line-height:1}
.kz-gap{display:flex;align-items:center;gap:7px;font-size:clamp(13px,1vw,17px);font-weight:750;padding:4px 12px 4px 9px;border-radius:20px;background:#131a36b8;white-space:nowrap}
.kz-gap i{width:10px;height:10px;border-radius:50%;border:2px solid #fff}
.kz-gap[data-ahead=true]{background:#0e5a5bcc}
.kz-map{position:absolute;right:calc(var(--right) + 2px);top:calc(var(--top) + 60px);width:clamp(92px,8.6vw,150px);filter:drop-shadow(0 3px 5px #0b102755)}
.kz-map svg{display:block;width:100%;overflow:visible}
.kz-map path{fill:none;stroke-linecap:round;stroke-linejoin:round}
.kz-keys{position:absolute;left:50%;top:calc(var(--top) + 3px);transform:translateX(-50%);display:flex;gap:7px;transition:opacity .8s,transform .8s;max-width:100%}
.kz-keys[data-gone=true]{opacity:0;transform:translate(-50%,-16px)}
.kz-keys span{display:flex;align-items:center;gap:7px;padding:6px 12px 6px 7px;border-radius:20px;background:#131a36bd;font-size:14px;font-weight:700;white-space:nowrap;transition:opacity .5s,background .2s}
.kz-keys span[data-used=true]{opacity:.38}
.kz-keys kbd{font:800 12px/1 ui-monospace,monospace;background:#fff;color:var(--kz-ink);padding:5px 7px;border-radius:7px;box-shadow:0 2px 0 #b9c4dd}
.kz-speed{position:absolute;left:calc(var(--left) - 2px);bottom:calc(var(--bottom) - 8px);width:clamp(150px,13.4vw,232px);aspect-ratio:1.28}
.kz-speed svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.kz-speed path{fill:none;stroke-linecap:round}
.kz-speed :is(b,small,em){position:absolute;left:0;right:0;text-align:center}
.kz-speed b{bottom:25%;font-size:clamp(50px,4.7vw,86px);line-height:.8;padding-right:.06em}
.kz-speed small{bottom:4%;color:#fff;font-size:clamp(14px,1.2vw,21px)}
.kz-speed em{top:23%;font-style:normal;font-size:clamp(9px,.72vw,13px);font-weight:850;letter-spacing:.08em;text-transform:uppercase;color:var(--kz-sea);text-shadow:0 0 4px var(--kz-ink),0 1px 3px var(--kz-ink)}
.kz-score{position:absolute;right:calc(var(--right) + 2px);bottom:calc(var(--bottom) - 6px);display:flex;flex-direction:column;align-items:flex-end}
.kz-score div{display:flex;align-items:baseline;gap:14px}
.kz-score b{font-size:clamp(34px,3.5vw,62px);line-height:1}
.kz-score strong{font-size:clamp(27px,2.7vw,48px);line-height:1;color:var(--kz-sun);transform-origin:100% 80%;transition:opacity .2s}
.kz-score strong[data-on=false]{opacity:0}
.kz-chain{height:7px;width:clamp(112px,10vw,180px);border-radius:5px;background:#131a3699;margin-top:7px;overflow:hidden;border:2px solid #131a36cc;transition:opacity .2s}
.kz-chain i{display:block;height:100%;background:var(--kz-sun);transform-origin:right;border-radius:4px}
.kz-pops{position:absolute;left:0;right:0;top:25%;display:grid;place-items:center}
.kz-pop{grid-area:1/1;font-size:clamp(28px,3.1vw,56px);white-space:nowrap;opacity:0;transform:translateY(0)}
.kz-pop u{text-decoration:none}.kz-pop[data-kind=score] u{color:var(--kz-sun)}
.kz-pop[data-kind=air]{color:var(--kz-sea)}.kz-pop[data-kind=boost]{color:var(--kz-sea)}.kz-pop[data-kind=bump]{color:#ffb3a3}.kz-pop[data-kind=finish]{color:var(--kz-sun)}
.kz-pop.go{animation:kz-pop 1.5s cubic-bezier(.2,1.1,.35,1) both}
@keyframes kz-pop{0%{opacity:0;transform:translateY(22px) scale(.5) rotate(-5deg)}11%{opacity:1;transform:translateY(0) scale(1.13) rotate(-3deg)}19%{transform:translateY(0) scale(1) rotate(-3deg)}72%{opacity:1;transform:translateY(-15px) scale(1) rotate(-3deg)}100%{opacity:0;transform:translateY(-56px) scale(.95) rotate(-3deg)}}
.kz-count{position:absolute;left:0;right:0;top:20%;text-align:center;font-size:clamp(82px,11vw,190px);line-height:1}
.kz-count.go{animation:kz-count .78s cubic-bezier(.2,1.2,.4,1) both}
@keyframes kz-count{0%{opacity:0;transform:scale(1.9)}22%{opacity:1;transform:scale(1)}70%{opacity:1}100%{opacity:0;transform:scale(.8)}}
.kz-place{font-size:.62em;margin-left:.35em;color:var(--kz-sun)}
.kz-wait{position:absolute;left:50%;bottom:22%;transform:translateX(-50%);font-size:15px;font-weight:700;padding:8px 15px;border-radius:20px;background:#131a36c9}
.kz-wait:empty{display:none}
.kz-hud[data-split] .kz-view[data-slot="1"] .kz-clock{left:18px}
.kz-hud[data-split] .kz-keys{top:auto;bottom:calc(var(--bottom) + 2px)}.kz-hud[data-split] .kz-keys span{font-size:12px;padding:4px 9px 4px 5px}
.kz-hud[data-split=vertical] .kz-view[data-slot="0"] :is(.kz-map,.kz-score){right:18px}
.kz-hud[data-split=vertical] .kz-view[data-slot="0"] .kz-map{top:var(--top)}
.kz-hud[data-split=vertical] .kz-view[data-slot="1"] .kz-speed{left:12px}
.kz-hud[data-split] .kz-speed{width:150px}.kz-hud[data-split] .kz-speed b{font-size:50px}.kz-hud[data-split] .kz-speed small{font-size:15px}
.kz-hud[data-split=horizontal] .kz-map{width:66px}.kz-hud[data-split=horizontal] .kz-view[data-slot="1"] .kz-map{top:14px}.kz-hud[data-split=horizontal] .kz-view[data-slot="1"] .kz-clock{top:14px}
.kz-hud[data-split=horizontal] .kz-keys{display:none}
.kz-hud[data-split] .kz-pop{font-size:clamp(19px,2.1vw,38px)}
@media(max-width:980px){.kz-keys span{font-size:12px;padding:4px 9px 4px 5px}.kz-keys{top:calc(var(--top) + 64px)}}
@media(max-width:760px){
  .kz-clock{left:var(--left);top:calc(var(--top) + 52px)}.kz-map{top:calc(var(--top) + 54px);width:74px}
  .stage.kz[data-device=touch] .kz-keys{display:none}
  .kz-keys{flex-wrap:wrap;justify-content:center;top:calc(var(--top) + 150px);width:88%}
  .kz-speed{width:142px}.kz-speed b{font-size:48px}.kz-pops{top:29%}
  /* Thumbs own the bottom corners, so the dial moves up over the buttons and the score joins the clock. */
  .stage.kz[data-device=touch] .kz-hud:not([data-split]) .kz-speed{left:auto;right:calc(var(--right) - 2px);bottom:calc(var(--bottom) + 92px);width:122px}
  .stage.kz[data-device=touch] .kz-hud:not([data-split]) .kz-speed b{font-size:41px}
  .stage.kz[data-device=touch] .kz-hud:not([data-split]) .kz-score{left:calc(var(--left) + 2px);right:auto;bottom:auto;top:calc(var(--top) + 118px);align-items:flex-start}
  .stage.kz[data-device=touch] .kz-score div:first-child{flex-direction:row-reverse}
}
@media(max-height:520px) and (orientation:landscape){
  .stage.kz[data-device=touch] .kz-hud:not([data-split]) .kz-speed{left:calc(var(--left) + 140px)}.stage.kz[data-device=touch] .kz-hud:not([data-split]) .kz-score{bottom:calc(var(--bottom) + 88px)}
  .kz-map{width:60px;top:calc(var(--top) + 48px)}.kz-keys{display:none}.kz-speed{width:128px}.kz-speed b{font-size:42px}
}
@media(prefers-reduced-motion:reduce){.kz-pop.go,.kz-count.go{animation-name:kz-still}@keyframes kz-still{0%,80%{opacity:1}100%{opacity:0}}}
`;

const ordinal = n => n + (n === 1 ? "st" : n === 2 ? "nd" : "rd");

/** The course seen from above, turned so the harbour is at the top. */
function ribbon(track) {
  const s = {}, points = [];
  for (let d = 0; d <= track.length; d += 14) { track.sample(d, 0, s); points.push([s.x, s.z]); }
  const [ax, az] = points[0], [bx, bz] = points.at(-1), turn = Math.atan2(bx - ax, -(bz - az)), c = Math.cos(-turn), q = Math.sin(-turn);
  const spin = (x, z) => [(x - ax) * c - (z - az) * q, (x - ax) * q + (z - az) * c];
  const turned = points.map(([x, z]) => spin(x, z)), xs = turned.map(p => p[0]), ys = turned.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), H = 190, k = H / (y1 - y0), wide = Math.max(70, (x1 - x0) * k * 1.7);
  // Bends are drawn wider than they are, so the ribbon reads at this size.
  const place = (x, y) => [((x - x0) / (x1 - x0)) * wide + 12, ((y - y0) / (y1 - y0)) * H + 12];
  const line = turned.map(p => place(...p));
  const at = new Float32Array(Math.ceil(track.length / 4 + 2) * 2);
  for (let i = 0; i < at.length / 2; i++) { track.sample(Math.min(track.length, i * 4), 0, s); at.set(place(...spin(s.x, s.z)), i * 2); }
  let d = "M" + line[0].map(v => v.toFixed(1)).join(" ");
  for (let i = 1; i < line.length - 1; i++) { const m = [(line[i][0] + line[i + 1][0]) / 2, (line[i][1] + line[i + 1][1]) / 2]; d += "Q" + [...line[i], ...m].map(v => v.toFixed(1)).join(" "); }
  d += "L" + line.at(-1).map(v => v.toFixed(1)).join(" ");
  return { d, box: "0 0 " + (wide + 24).toFixed(0) + " " + (H + 24), at, end: line.at(-1) };
}
const ARC = "M22 128A78 78 0 1 1 170 128"; // in a 192 × 150 box
const keysFor = { keyboard: [["← →", "Carve"], ["↑", "Tuck"], ["Space", "Slide"], ["J", "Ollie"]], gamepad: [["LS", "Carve"], ["RT", "Tuck"], ["B", "Slide"], ["A", "Ollie"]], p1: [["A D", "Carve"], ["W", "Tuck"], ["G", "Slide"], ["F", "Ollie"]], p2: [["← →", "Carve"], ["↑", "Tuck"], ["M", "Slide"], ["N", "Ollie"]] };

export function createHud({ canvas, race, options, accents }) {
  const stage = canvas?.closest?.(".stage");
  if (!stage) return null;
  const split = options.coopMode === "local2p" || options.mode === "botvbot";
  const style = document.createElement("style");
  style.textContent = styles;
  const root = document.createElement("div");
  root.className = "kz-hud";
  root.setAttribute("aria-hidden", "true");
  stage.classList.add("kz");
  const map = ribbon(race.track), slots = split ? [0, 1] : [race.focus];
  const views = slots.map(slot => {
    const el = document.createElement("div");
    el.className = "kz-view";
    el.dataset.slot = String(split ? slot : 0);
    el.innerHTML = `
      <div class="kz-clock"><b class="kz-type" data-k="time">0:00.0</b><span class="kz-gap" data-k="gap"><i></i><span></span></span></div>
      <div class="kz-map"><svg viewBox="${map.box}"><path d="${map.d}" stroke="#131a36" stroke-width="15" opacity=".82"/><path d="${map.d}" stroke="#fff" stroke-width="8.5"/><path d="${map.d}" data-k="run" stroke="#ffb13d" stroke-width="8.5" pathLength="1000" stroke-dasharray="0 1200"/>
        <circle cx="${map.end[0]}" cy="${map.end[1]}" r="7.5" fill="#ff5f6d" stroke="#131a36" stroke-width="3"/><g data-k="vans"></g><g data-k="dots"></g></svg></div>
      <div class="kz-keys" data-k="keys"></div>
      <div class="kz-pops"><span class="kz-pop kz-type"></span><span class="kz-pop kz-type"></span><span class="kz-pop kz-type"></span></div>
      <div class="kz-count kz-type" data-k="count"></div><div class="kz-wait" data-k="wait"></div>
      <div class="kz-speed"><svg viewBox="0 0 192 150"><path d="${ARC}" stroke="#131a36" stroke-width="19" opacity=".62"/><path d="${ARC}" stroke="#ffffff40" stroke-width="10"/><path d="${ARC}" data-k="rush" stroke="#fff" stroke-width="5" pathLength="100" stroke-dasharray="0 200"/><path d="${ARC}" data-k="gust" stroke="#7be8ff" stroke-width="11" pathLength="100" stroke-dasharray="0 200"/></svg>
        <b class="kz-type" data-k="speed">0</b><small class="kz-type">km/h</small><em data-k="wind">Tailwind</em></div>
      <div class="kz-score"><div><strong class="kz-type" data-k="chain" data-on="false">×1</strong><b class="kz-type" data-k="score">0</b></div><div class="kz-chain"><i data-k="left"></i></div></div>`;
    root.append(el);
    const get = k => el.querySelector(`[data-k=${k}]`), k = {};
    for (const n of ["time", "gap", "run", "vans", "dots", "keys", "count", "wait", "rush", "gust", "speed", "wind", "chain", "score", "left"]) k[n] = get(n);
    k.gapText = k.gap.querySelector("span");
    k.gapDot = k.gap.querySelector("i");
    const ns = "http://www.w3.org/2000/svg", dot = (r, fill, parent, w = 3) => { const c = document.createElementNS(ns, "circle"); c.setAttribute("r", r); c.setAttribute("fill", fill); c.setAttribute("stroke", "#131a36"); c.setAttribute("stroke-width", w); parent.append(c); return c; };
    const cars = race.track.vans.map(() => dot(4, "#9fd0f2", k.vans, 2));
    const order = race.riders.map((c, i) => i).sort((a, b) => (a === slot) - (b === slot)), dots = [];
    for (const i of order) dots[i] = dot(i === slot ? 9 : 7, accents[i], k.dots);
    k.gapDot.style.background = accents[race.rivalOf(slot).slot];
    return { slot, el, k, cars, dots, pops: [...el.querySelectorAll(".kz-pop")], pop: 0, seen: 0, shown: {}, near: [], used: 0, device: "", count: 0 };
  });
  const world = canvas.nextElementSibling;
  canvas.parentNode.insertBefore(root, world);
  stage.append(style);

  const points = new Intl.NumberFormat("en-US");
  function restart(el) { el.classList.remove("go"); void el.offsetWidth; el.classList.add("go"); }
  function pop(v, text, kind) {
    const el = v.pops[v.pop = (v.pop + 1) % v.pops.length], cut = text.indexOf(" +");
    for (const o of v.pops) if (o !== el) o.classList.remove("go");
    el.textContent = cut > 0 ? text.slice(0, cut) + " " : text;
    if (cut > 0) { const u = document.createElement("u"); u.textContent = text.slice(cut + 1); el.append(u); }
    el.dataset.kind = kind;
    restart(el);
  }
  const mark = (c, d) => { const i = Math.max(0, Math.min(map.at.length / 2 - 1, Math.round(d / 4))) * 2; c.setAttribute("cx", map.at[i].toFixed(1)); c.setAttribute("cy", map.at[i + 1].toFixed(1)); };
  function layout() {
    if (!split) return;
    const pick = options.settings?.splitLayout, tall = pick === "vertical" || (pick !== "horizontal" && canvas.clientWidth >= canvas.clientHeight);
    root.dataset.split = tall ? "vertical" : "horizontal";
  }
  return {
    root, stage,
    reset() { for (const v of views) { v.seen = 0; v.shown = {}; v.near = []; v.used = 0; v.device = ""; v.count = 0; v.placed = false; for (const p of v.pops) p.classList.remove("go"); v.k.count.textContent = ""; } },
    /** `state` holds the drawn positions, so dials and picture agree. Only changed text touches the page. */
    frame(state) {
      const t = race.tick - LIGHTS;
      if (split) layout();
      for (let n = 0; n < views.length; n++) {
        const v = views[n], c = race.riders[v.slot], k = v.k, was = v.shown, s = state[v.slot], done = c.finishAt > 0;
        const tenth = Math.max(0, Math.floor(((done ? c.finishAt : race.tick) - LIGHTS) / 6));
        if (was.tenth !== tenth) { was.tenth = tenth; k.time.textContent = raceClock(tenth * 6); }
        const gap = done ? 1e6 + c.place : Math.round(race.gapOf(v.slot));
        if (was.gap !== gap) {
          was.gap = gap;
          k.gapText.textContent = done ? "Finished " + ordinal(c.place) : race.rivalOf(v.slot).name + (gap ? " " + Math.abs(gap) + " m " + (gap > 0 ? "behind" : "ahead") : " level");
          k.gap.dataset.ahead = String(gap >= 0);
        }
        const speed = kmh(s.v);
        if (was.speed !== speed) { was.speed = speed; k.speed.textContent = speed; k.rush.setAttribute("stroke-dasharray", Math.round(Math.min(100, (s.v / 29.3) * 100)) + " 200"); }
        const filling = c.sliding && c.wind <= 0, gust = Math.round(Math.max(0, filling ? Math.min(1, c.charge) : c.wind / c.windMax) * 100);
        const mood = filling ? (c.charge >= 0.85 ? 2 : 1) : c.wind > 0 ? 3 : 0;
        if (was.gust !== gust) { was.gust = gust; k.gust.setAttribute("stroke-dasharray", gust + " 200"); k.gust.setAttribute("opacity", gust ? 1 : 0); }
        if (was.mood !== mood) { was.mood = mood; k.gust.setAttribute("stroke", ["#7be8ff", "#ffb26b", "#ffd23e", "#7be8ff"][mood]); k.wind.textContent = ["", "Charging", "Let go!", "Tailwind"][mood]; }
        if (was.score !== c.points) { was.score = c.points; k.score.textContent = points.format(c.points); }
        if (was.chain !== c.chain) { was.chain = c.chain; k.chain.textContent = "×" + Math.max(1, c.chain); k.chain.dataset.on = String(c.chain > 1); k.left.parentNode.style.opacity = c.chain ? 1 : 0; }
        const left = c.chain ? Math.round(Math.max(0, (c.chainUntil - race.tick) / 2.4)) : 0;
        if (was.left !== left) { was.left = left; k.left.style.transform = "scaleX(" + left / 100 + ")"; }
        const run = Math.round((Math.min(race.track.length, Math.max(0, s.d)) / race.track.length) * 1000);
        if (was.run !== run) { was.run = run; k.run.setAttribute("stroke-dasharray", run + " 1200"); }
        if (race.tick % 3 === 0 || !v.placed) {
          for (let i = 0; i < race.riders.length; i++) mark(v.dots[i], state[i].d);
          for (let i = 0; i < v.cars.length; i++) { const d = vanAt(race.track.vans[i], t), near = d > s.d - 30 && d < race.track.length && d - s.d < 420; if (v.near[i] !== near) { v.near[i] = near; v.cars[i].setAttribute("opacity", near ? 1 : 0); } if (near) mark(v.cars[i], d); }
          v.placed = true;
        }
        if (c.noteId !== v.seen) {
          v.seen = c.noteId;
          const rush = c.strong && c.note.startsWith("Slide +") && c.windMax > 1.15;
          if (c.note && race.tick - c.noteAt < 30) pop(v, rush ? "Tailwind Boost!" + c.note.slice(5) : c.note, rush ? "boost" : c.noteKind);
        }
        const beat = t < 0 ? (race.tick >= 12 ? 3 - Math.min(2, Math.floor((race.tick - 12) / 48)) : 0) : t < 50 ? 4 : 0;
        if (beat !== v.count) { v.count = beat; k.count.textContent = beat === 4 ? "GO!" : beat || ""; if (beat) restart(k.count); }
        const wait = done && !race.ended && race.two && race.tick - c.finishAt > CHEER / 2;
        if (was.wait !== wait) { was.wait = wait; k.wait.textContent = wait ? "Waiting for the other skater" : ""; }
        // Hints leave once each control has been used, or after a while.
        const device = split ? (v.slot ? "p2" : "p1") : options.device?.() === "gamepad" ? "gamepad" : "keyboard";
        if (device !== v.device) { v.device = device; k.keys.innerHTML = keysFor[device].map(([a, b]) => "<span><kbd>" + a + "</kbd>" + b + "</span>").join(""); was.used = -1; }
        if (t > 0) v.used |= (Math.abs(c.lean) > 0.5 ? 1 : 0) | (c.tuck ? 2 : 0) | (c.sliding ? 4 : 0) | (c.hop ? 8 : 0);
        if (was.used !== v.used) { was.used = v.used; for (let i = 0; i < 4; i++) if (v.used & (1 << i) && k.keys.children[i]) k.keys.children[i].dataset.used = "true"; }
        const gone = t > 60 * 13 || (v.used === 15 && t > 120);
        if (was.gone !== gone) { was.gone = gone; k.keys.dataset.gone = String(gone); }
      }
    },
    dispose() { root.remove(); style.remove(); stage.classList.remove("kz"); },
  };
}
