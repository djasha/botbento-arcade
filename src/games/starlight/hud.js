// The show's own overlay: theme recipe, look cards, station prompts, pose track and
// judges. It sits beside the canvas, never takes input and is removed on dispose.
import { padBadge, readPad } from "../../gamepad.js";
import { LENGTH, ROUNDS, STATIONS } from "./sim.js";
import { DYES, JUDGES, PIECES, SLOTS, THEMES, scoreLook } from "./wardrobe.js";

const G = {
  gown: "M9 3l3 2 3-2 .6 5-1.4 3 4.3 10H5.500l4.300-10L8.400 8z", suit: "M8 3l4 5 4-5 4 3-1 6-2-.5V21h-3.500V13h-3V21H7V11.500L5 12 4 6z", cyber: "M8 3h8l4 4-1.500 6-2.500-1v3H8v-3l-2.500 1L4 7zM9 16h6l1 5h-3l-1-3-1 3H8z", mini: "M9 3l3 2 3-2 .5 6 3 8c-2 2-4-.5-6.500 1-2.500-1.500-4.500 1-6.500-1l3-8z",
  cape: "M9 4c2 1.500 4 1.500 6 0l4 16c-2 1.500-3-1-4.700 0S11 21.500 9.500 20 7 21.500 5 20z", wings: "M12 12C9 5 4 3 2.500 4.500S5 12 12 12zm0 0c3-7 8-9 9.500-7.500S19 12 12 12zm0 0c-5 0-7 4-6 6s5-1 6-6zm0 0c5 0 7 4 6 6s-5-1-6-6z", hat: "M7 12c0-5 2-7 5-7s5 2 5 7c3 .4 5 1.300 5 2.500 0 1.700-4.500 3-10 3s-10-1.300-10-3C2 13.300 4 12.400 7 12z", tiara: "M3 8l4 4 2-6 3 5 3-5 2 6 4-4-2 10H5z",
  pearls: "M4.500 6a1.600 1.600 0 103 1 1.600 1.600 0 10-3-1zM6 11a1.700 1.700 0 103.200.8A1.700 1.700 0 106 11zm4.300 3.200a1.800 1.800 0 103.400 0 1.800 1.800 0 10-3.400 0zM15 11.800a1.700 1.700 0 103.200-.8 1.700 1.700 0 10-3.200.8zM16.500 7a1.600 1.600 0 103-1 1.600 1.600 0 10-3 1zM11 19.500l1-2 1 2-1 2.500z", shades: "M2 9h20v2l-1.500.500C20 15 18.500 16.500 16.500 16.500S13 15 12.700 11.500h-1.400C11 15 9.500 16.500 7.500 16.500S4 15 3.500 11.500L2 11z", heels: "M3 6c2 4 6 5.500 9 7 3 1.300 8 1.300 9 4.500H13L7.500 13 7 20H5.500L5 12C4 10 3 8 3 6z", boots: "M8 3h7l-.5 10c2 1 5 1.500 5.500 4H13l-1-1.500V20H8.500z",
};
const ARROW = ["rotate(-90 12 12)", "rotate(90 12 12)", "", "rotate(180 12 12)"];
const cueIcon = (k) => k < 4 ? `<svg viewBox="0 0 24 24"><path transform="${ARROW[k]}" d="M12 3l8 9h-5v9H9v-9H4z"/></svg>` : k === 5 ? '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 107.700 10.200l-2.900-.8A5 5 0 1112 7v3l5-4.500L12 1z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M12 2l2.800 6.700 7.200.6-5.500 4.700 1.700 7L12 17.200 5.800 21l1.700-7L2 9.300l7.200-.6z"/></svg>';
export const icon = (k) => `<svg viewBox="0 0 24 24"><path d="${G[k]}"/></svg>`;
const NAMES = ["Left", "Right", "Reach up", "Curtsy", "Signature", "Twirl", "Duo Finale"], GRADE = ["Missed", "Nice", "Great", "Perfect"];

// The checklist counts exact requests. Partial-credit garments still score,
// but never light the badge or award the co-op bonus.
export function matches(look, theme) {
  return {
    palette: theme.dyes.includes(look.base?.d),
    cut: theme.bases.includes(look.base?.k),
    accessories: SLOTS.filter(k => look[k] === theme.wants[k]).length,
  };
}

const CSS = `.slr{position:absolute;inset:0;pointer-events:none;z-index:1;font:600 14px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff8f0;overflow:hidden;--a:#ff4f9a;--b:#19c6e6}.slr *{box-sizing:border-box}.slr[hidden],.slr [hidden]{display:none!important}
.slr svg{width:1em;height:1em;fill:currentColor;display:block}.slr .card{background:#1a1022d9;border:1px solid #ffffff24;border-radius:14px;box-shadow:0 8px 26px #0006}
.slr .brief{position:absolute;left:50%;top:calc(max(12px,env(safe-area-inset-top)) + var(--drop,58px));transform:translateX(-50%);display:flex;align-items:center;gap:14px;padding:8px 16px 8px 10px;white-space:nowrap}.slr .clock{width:50px;height:50px;border-radius:50%;display:grid;place-items:center;font-size:20px;font-variant-numeric:tabular-nums;background:conic-gradient(var(--gold,#f3c977) var(--p,100%),#ffffff1f 0);position:relative}.slr .clock b{width:40px;height:40px;border-radius:50%;background:#1a1022;display:grid;place-items:center}.slr .clock.hot{--gold:#ff5d6c}
.slr .brief strong{display:block;font:600 19px/1.15 Georgia,"Times New Roman",serif}.slr .recipe{display:flex;gap:6px;margin-top:5px;font-size:19px;align-items:center}.slr .recipe i{width:15px;height:15px;border-radius:50%;border:2px solid #fff}.slr .recipe em{width:1px;height:18px;background:#ffffff38;margin:0 3px}
.slr .look{position:absolute;bottom:calc(max(14px,env(safe-area-inset-bottom)) + var(--lift,0px));padding:9px 12px;width:226px;border-color:color-mix(in srgb,var(--c) 70%,#fff0)}.slr .look.l{left:max(14px,env(safe-area-inset-left));--c:var(--a)}.slr .look.r{right:max(14px,env(safe-area-inset-right));--c:var(--b)}.slr .look header{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.slr .look header span{color:var(--c);filter:brightness(1.35)}.slr .look header b{font-size:18px;font-variant-numeric:tabular-nums}
.slr .bar{height:6px;border-radius:4px;background:#ffffff22;margin:6px 0 8px;overflow:hidden}.slr .bar i{display:block;height:100%;width:100%;transform-origin:left;transform:scaleX(0);background:linear-gradient(90deg,var(--c),#ffe6a8);transition:transform .25s}.slr .slots{display:flex;gap:5px}.slr .slots span{flex:1;aspect-ratio:1;border-radius:9px;display:grid;place-items:center;font-size:21px;background:#ffffff12;color:#ffffff59;position:relative}.slr .slots .on{background:color-mix(in srgb,var(--c) 45%,#241630);color:#fff}.slr .slots .off{background:#6b4a2c;color:#ffe1b8}.slr .slots u{position:absolute;right:3px;bottom:3px;width:9px;height:9px;border-radius:50%;border:1.5px solid #fff}.slr .slots s{position:absolute;left:3px;top:2px;font-size:10px;text-decoration:none;color:#ffe39c}
.slr .tip{position:absolute;left:0;top:0;padding:6px 11px 6px 7px;border-radius:12px;background:#1a1022e8;border:1.5px solid var(--c);display:flex;gap:7px;align-items:center;white-space:nowrap;will-change:transform}.slr .tip kbd{font:700 12px/1 system-ui,sans-serif;padding:5px 7px;border-radius:6px;background:var(--c);color:#170d1f;min-width:22px;text-align:center}.slr .gauge{width:118px;height:13px;border-radius:8px;background:#ffffff2b;position:relative;overflow:hidden}.slr .gauge u{position:absolute;top:0;bottom:0;background:#ffd36a}.slr .gauge i{position:absolute;top:-2px;bottom:-2px;width:4px;border-radius:2px;background:#fff;box-shadow:0 0 0 2px #1a1022}
.slr .say{position:absolute;left:50%;top:31%;transform:translate(-50%,-50%);text-align:center;text-shadow:0 2px 18px #000a,0 0 3px #000;opacity:0}.slr .say.go{animation:slr-say var(--t,1.7s) cubic-bezier(.2,.9,.3,1) both}.slr .say b{display:block;font:600 clamp(30px,5.4vw,62px)/1.02 Georgia,"Times New Roman",serif;color:#fff3d8}.slr .say small{font-size:clamp(14px,1.8vw,19px);color:#ffe9f3}@keyframes slr-say{0%{opacity:0;transform:translate(-50%,-30%) scale(.92)}12%,78%{opacity:1;transform:translate(-50%,-50%)}100%{opacity:0;transform:translate(-50%,-62%)}}
.slr .track{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(max(16px,env(safe-area-inset-bottom)) + var(--lift,0px));width:min(760px,94vw);padding:10px 12px;overflow:hidden}.slr .lane{position:relative;height:54px;border-radius:12px;background:#ffffff0f;overflow:hidden}.slr .lane p i{font-style:normal}.slr .lane+.lane{margin-top:7px}.slr .lane.l{--c:var(--a)}.slr .lane.r{--c:var(--b)}.slr .ring{position:absolute;left:84px;top:4px;width:46px;height:46px;margin-left:-23px;border-radius:50%;border:3px solid var(--c);background:#0006}.slr .ring.due{box-shadow:0 0 14px var(--c),inset 0 0 8px var(--c);border-color:#fff}.slr .ring.hit{animation:slr-hit .35s ease-out}@keyframes slr-hit{0%{transform:scale(1.4);background:var(--c)}100%{transform:scale(1)}}.slr .cue{position:absolute;left:0;top:7px;width:40px;height:40px;margin-left:-20px;border-radius:50%;display:grid;place-items:center;font-size:24px;background:var(--c);color:#170d1f;will-change:transform}.slr .cue.big{background:#ffe08a;box-shadow:0 0 0 3px #fff}.slr .cue.g0{background:#5a4a62;color:#ffffff80}.slr .lane p{position:absolute;right:0;top:0;height:100%;width:var(--note,196px);margin:0;padding:0 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;background:#2b2036;z-index:1;white-space:nowrap}.slr .lane p b{font-size:17px;color:#ffe7b0}
.slr .hype{position:absolute;top:calc(max(12px,env(safe-area-inset-top)) + var(--drop,58px));width:min(230px,31vw);padding:8px 12px}.slr .hype.l{left:max(14px,env(safe-area-inset-left));--c:var(--a)}.slr .hype.r{right:max(14px,env(safe-area-inset-right));--c:var(--b)}.slr .hype div:first-child{display:flex;justify-content:space-between}.slr .hype .bar{margin:6px 0 2px;height:9px}
.slr .judges{position:absolute;left:50%;bottom:max(20px,env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:14px;width:min(860px,95vw)}.slr .judges section{flex:1;padding:14px 16px;--c:var(--a)}.slr .judges section+section{--c:var(--b)}.slr .judges h3{margin:0 0 8px;font:600 20px/1.1 Georgia,serif;display:flex;justify-content:space-between}.slr .judges h3 span{font:700 17px system-ui,sans-serif;font-variant-numeric:tabular-nums}.slr .judges dl{display:grid;grid-template-columns:auto 1fr;gap:5px 14px;margin:0;align-items:center}.slr .judges dt{color:#f3dfeb}.slr .judges dd{margin:0;display:flex;gap:3px;font-size:21px;color:#ffffff30;justify-content:flex-end}.slr .judges dd i{animation:slr-star .4s both;animation-delay:calc(var(--n)*.09s + .25s)}.slr .judges dd i.y{color:#ffd45e}@keyframes slr-star{0%{transform:scale(0)}70%{transform:scale(1.35)}100%{transform:scale(1)}}.slr .judges em{display:block;margin-top:8px;font-style:normal;color:#ffe7b0}
.slr .checks{display:flex;gap:4px;margin:6px 0 0;font-size:11px}
.slr .checks b{display:flex;align-items:center;justify-content:center;gap:2px;flex:1;padding:3px 2px;border-radius:6px;background:#ffffff13;color:#f9e9f2}
.slr .checks b.done{background:#ffe094;color:#2f1830}.slr .checks .done:after{content:"✓"}
.slr .checks svg{font-size:15px}
.slr .recipe label{display:grid;grid-template-rows:auto 1fr;gap:2px;font-size:9px;letter-spacing:.07em;text-transform:uppercase;color:#f6d49d}
.slr .recipe label span{display:flex;align-items:center;gap:4px;font-size:19px;color:white}
.slr .duo{position:absolute;top:0;left:0;width:158px;margin:-26px -79px;text-align:center;padding:6px 8px;font-size:12px;color:#ffdf95;border-color:#f6d49d80;will-change:transform}
.slr .duo small{display:block;color:white;font-weight:500;font-size:11px}
.slr .duo div{display:flex;gap:3px;margin:4px 3px}.slr .duo i{flex:1;height:4px;border-radius:4px;background:#ffffff30}
.slr .duo i.done{background:#ffdd86;box-shadow:0 0 8px #ffc264}
.slr .duo.match{animation:slr-glow .65s ease-out;border-color:#ffdc85;box-shadow:0 0 16px #ffbd4bbd,inset 0 0 10px #ffbd4b45}
@keyframes slr-glow{from{background:#96612d;box-shadow:0 0 28px #ffd36e}}
.slr .cover{position:absolute;inset:3%;border:2px solid #ffe6a4;outline:1px solid #ffd77b;outline-offset:-7px;box-shadow:inset 0 0 45px #ffbf474d,0 0 12px #fca8;color:#fff7da;text-shadow:0 1px 5px #23112c,0 0 12px #8e4c18}
.slr .cover i{position:absolute;line-height:1;font-style:normal;font-size:clamp(32px,6vw,80px);color:#fff8df;text-shadow:0 0 8px #ffc94b,0 0 20px #ffd87f;transform:translate(-50%,-50%)}
.slr .cover i:nth-child(even){right:0;transform:translate(50%,-50%)}.slr .cover i:nth-child(n+3){top:100%}
.slr .cover header{position:absolute;bottom:5%;left:0;right:0;text-align:center;font:italic 600 clamp(32px,5vw,70px)/1 Georgia,serif}
.slr .cover small{display:block;font:700 clamp(10px,1vw,14px)/2 system-ui;letter-spacing:.28em;text-transform:uppercase}
.slr .shutter{position:absolute;inset:0;background:white}
@media (max-width:760px),(max-height:520px){.slr .checks{font-size:10px;gap:2px}.slr .checks svg{font-size:12px}.slr .recipe label{font-size:8px}.slr .recipe label span{font-size:15px;gap:2px}.slr .recipe i{width:12px;height:12px}.slr .duo{width:122px;margin:-22px -61px;font-size:10px;padding:4px}.slr .duo small{font-size:9px}.slr .checks b{padding:2px 0}}
@media (max-width:390px){.slr .checks svg{display:none}.slr .recipe label{letter-spacing:0}.slr .brief{max-width:98vw}}
@media (max-width:760px){.slr{font-size:12px}.slr .brief{gap:9px;padding:6px 11px 6px 7px}.slr .brief strong{font-size:15px}.slr .recipe{font-size:15px;gap:4px}.slr .look{width:min(168px,46vw);padding:7px 9px}.slr .slots{gap:3px}.slr .slots span{font-size:16px;border-radius:7px}.slr .lane{height:44px}.slr .ring{width:38px;height:38px;margin-left:-19px;top:3px;left:58px}.slr .cue{width:32px;height:32px;margin-left:-16px;top:6px;font-size:18px}.slr .lane{--note:112px}.slr .lane p{padding:0 7px}.slr .lane p i{display:none}.slr .judges{gap:8px}.slr .judges section{padding:10px}.slr .judges h3{font-size:15px}.slr .judges dd{font-size:15px;gap:1px}.slr .hype{width:38vw}.slr .tip{padding:4px 8px 4px 5px}}
@media (max-aspect-ratio:3/4){.slr .say{top:19%;width:96%}.slr .judges{bottom:calc(12px + var(--lift,0px))}}
.slr :is(.brief,.show):not([hidden])~.say{top:max(31%,calc(var(--drop,58px) + 144px))}
@media (max-height:520px){.slr{--drop:4px}.slr .look{width:190px;padding:6px 9px}.slr .slots span{font-size:16px}.slr .lane{height:38px}.slr .lane+.lane{margin-top:4px}.slr .ring{width:32px;height:32px;top:3px;margin-left:-16px}.slr .cue{width:28px;height:28px;margin-left:-14px;top:5px;font-size:16px}.slr .judges section{padding:8px 12px}}
/* The stage ends above the 2P rail. Measurements use that same origin. */
.slr :is(.brief,.hype){top:var(--bar,70px)}
.slr .track,.slr .look,.stage:has(.coop-rail) .slr .judges{bottom:var(--floor,16px)}
.slr .cover header{bottom:var(--floor,16px)}
@media (max-width:560px) and (orientation:portrait){
  .stage:has(.coop-rail) .slr .duo,.slr .duo{transform:none!important;left:50%;top:calc(var(--bar,70px) + 74px);margin-top:0}
  .slr .look{width:calc(50% - 18px)}
  .slr .look header b{font-size:14px}
  .slr .judges dl{gap:4px}
  .slr .judges dd{font-size:12px}
  .slr .judges section{padding:8px;min-width:0}
  .slr .judges h3{flex-wrap:wrap}
  .slr .track{padding:7px}
  .slr .lane{--note:90px}
  .slr .lane p{gap:2px}
  .slr .lane p b{font-size:13px}
  .slr :is(.brief,.show):not([hidden])~.say{top:calc(var(--bar,70px) + 158px)}
}
@media (max-height:520px){
  .slr .look{bottom:auto;top:var(--bar,70px);width:min(190px,23vw);font-size:12px}
  .slr .look header b{font-size:14px}
  .slr .look .bar{margin:4px 0}
  .slr .brief{padding:4px 10px;gap:10px}
  .slr .brief strong{font-size:15px}
  .slr .clock{width:42px;height:42px}.slr .clock b{width:34px;height:34px}
  .slr .duo{transform:none!important;left:50%;top:auto;bottom:8px;margin-bottom:0}
  .slr .lane{--note:100px;font-size:12px}.slr .lane p{padding:0 6px}.slr .lane p i{display:none}
  .slr .ring{left:45px}
  .slr .track,.slr .judges,.slr .cover header{width:var(--gap,52vw);left:var(--center,50%);bottom:8px;transform:translateX(-50%)}
  .slr .track{padding:5px 7px}
  .slr .judges{gap:5px;font-size:12px}.slr .judges section{min-width:0;padding:6px}
  .slr .judges h3,.slr .judges h3 span{font-size:14px}.slr .judges dd{font-size:14px}
  .slr .tip{padding:4px 6px;font-size:12px}
  .slr .say b{font-size:28px}
}
.slr.reduce *{animation:none!important;transition:none!important}.slr.reduce .say.go{opacity:1}`;

// Reuse transform values for the moving cues and prompts on Typed OM browsers.
function mover(node) {
  if (!node.attributeStyleMap || !window.CSSTranslate || !window.CSSTransformValue)
    return (x, y = 0) => { node.style.transform = `translate(${x}px,${y}px)`; };
  const move = new CSSTranslate(window.CSS.px(0), window.CSS.px(0));
  const transform = new CSSTransformValue([move]);
  return (x, y = 0) => {
    move.x.value = x; move.y.value = y;
    node.attributeStyleMap.set("transform", transform);
  };
}

export function runwayBounds(stage, bar, stick, pedals) {
  const left = stick?.width ? stick.right - stage.left + 10 : 10;
  const right = pedals?.width ? pedals.left - stage.left - 10 : stage.width - 10;
  const bottom = Math.min(stick?.height ? stick.top : Infinity, pedals?.height ? pedals.top : Infinity);
  return {
    bar: Math.max(8, bar - stage.top + 8),
    floor: Math.max(16, stage.bottom - bottom + 10),
    gap: Math.max(0, Math.min(620, right - left)),
    center: (left + right) / 2,
  };
}

export function createHud(canvas, { names, accents, coopMode, versus, localSlot, reducedMotion }) {
  const parent = canvas?.parentElement; if (typeof document === "undefined" || !parent?.append) return null;
  const el = document.createElement("div"); el.className = reducedMotion ? "slr reduce" : "slr"; el.hidden = true; el.setAttribute("aria-hidden", "true"); el.style.setProperty("--a", accents[0]); el.style.setProperty("--b", accents[1] === accents[0] ? "#19c6e6" : accents[1]);
  const checks = `<div class="checks"><b><svg viewBox="0 0 24 24"><path d="M12 2C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-13Z"/></svg>Dye</b><b>${icon("gown")}Cut</b><b>${icon("tiara")}<span></span></b></div>`;
  const look = (s) => `<div class="look card ${s}"><header><span></span><b></b></header><div class="bar"><i></i></div><div class="slots">${["base", ...SLOTS].map(() => "<span></span>").join("")}</div>${checks}</div>`, lane = (s) => `<div class="lane ${s}"><div class="ring"></div><p><span></span><b></b></p></div>`, hype = (s) => `<div class="hype card ${s}"><div><span></span><b></b></div><div class="bar"><i></i></div></div>`;
  const duo = '<div class="duo card"><b>Duo Harmony</b><div><i></i><i></i><i></i><i></i></div><small></small></div>';
  const cover = '<div class="cover" hidden><i>✦</i><i>✦</i><i>✦</i><i>✦</i><header><small>Starlight · Cover edition</small>Duo Finale</header></div><div class="shutter" hidden></div>';
  el.innerHTML = `<style>${CSS}</style><div class="brief card"><div class="clock"><b></b></div><div><strong></strong><div class="recipe"></div></div></div><div class="back">${duo}${look("l")}${look("r")}<div class="tip" style="--c:var(--a)"></div><div class="tip" style="--c:var(--b)"></div></div><div class="show">${hype("l")}${hype("r")}<div class="track card">${lane("l")}${lane("r")}</div></div><div class="judges"></div><div class="say"><b></b><small></small></div>${cover}`; parent.append(el);
  const $ = (q) => el.querySelector(q), $$ = (q) => [...el.querySelectorAll(q)], set = (n, k, v) => { if (n[k] !== v) n[k] = v; };
  const n = { brief: $(".brief"), clock: $(".clock"), sec: $(".clock b"), title: $(".brief strong"), recipe: $(".recipe"), back: $(".back"), show: $(".show"), judges: $(".judges"), say: $(".say"), looks: $$(".look"), tips: $$(".tip"), lanes: $$(".lane"), hypes: $$(".hype") };
  const person = (i) => names[i] + (coopMode === "solo" && i === 1 ? " (AI)" : coopMode === "online2p" && i === localSlot ? " (you)" : ""); let themeKey = "", round = -1, cueNodes = [], track = {}, judged = null, drop = "", dropAt = 0;
  const moveTips = n.tips.map(mover), meter = $(".duo"), moveMeter = mover(meter);
  const segments = $$(".duo i"), hint = $(".duo small"), frame = $(".cover"), shutter = $(".shutter");
  meter.hidden = versus;
  let coverVisible = false, meterX, meterY;
  const tipText = ["", ""], previous = [{}, {}], lastPrompt = [{}, {}], near = [0, 0, 0];
  const keySets = { solo: ["Space", "Shift"], p1: ["F", "G"], p2: ["N", "M"], touch: ["Style", "Tailor"] };
  const coarse = matchMedia("(pointer:coarse)");
  const hypes = n.hypes.map((h, i) => {
    h.querySelector("span").textContent = person(i);
    const ring = n.lanes[i].querySelector(".ring");
    ring.addEventListener("animationend", () => ring.classList.remove("hit"));
    return { number: h.querySelector("b"), bar: h.querySelector(".bar i"), ring: n.lanes[i].querySelector(".ring") };
  });
  let lastSec = -1, until = 0;
  const pads = [null, null];
  function refreshPads() {
    for (let i = 0; i < 2; i++) {
      const family = readPad(i)?.family;
      pads[i] = family ? keySets[family] ??= [padBadge("action", family), padBadge("alt", family)] : null;
    }
  }
  refreshPads();
  let lastMode, lastPhase, bounds;
  const remeasure = () => {
    drop = ""; track = {};
    for (const cache of lastPrompt) cache.width = 0;
  };
  const observer = new ResizeObserver(remeasure);
  observer.observe(parent);
  for (const node of parent.querySelectorAll("#stats,#pad,#stick,.pedals,.hudtop")) observer.observe(node);
  window.addEventListener("resize", remeasure);
  window.addEventListener("gamepadconnected", refreshPads);
  window.addEventListener("gamepaddisconnected", refreshPads);
  function keys(slot) {
    if (document.documentElement.dataset.inputMode === "gamepad" && pads[0])
      return coopMode === "local2p" && slot ? pads[1] ?? pads[0] : pads[0];
    if (coarse.matches && (coopMode !== "local2p" || !slot)) return keySets.touch;
    return coopMode === "local2p" ? slot ? keySets.p2 : keySets.p1 : keySets.solo;
  }
  const mine = (i) => coopMode === "local2p" || i === localSlot;
  function say(title, small = "", secs = 1.7) { until = performance.now() + secs * 1000; n.say.querySelector("b").textContent = title; n.say.querySelector("small").textContent = small; n.say.style.setProperty("--t", secs + "s"); n.say.classList.remove("go"); void n.say.offsetWidth; n.say.classList.add("go"); }
  function prompt(s, p, labels) {
    const o = STATIONS[p.focus], [A, B] = labels, item = p.item && PIECES[p.item.k], base = item?.slot === "base"; if (p.sew) return "sew"; if (!o) return item && !versus && !s.players[1-p.slot].item && !s.flights.length ? `<kbd>${B}</kbd>Pass ${item.name}` : "";
    const k = (key, text) => `<kbd>${key}</kbd>${text}`;
    if (o.type === "rack" || o.type === "display") return k(A, p.item?.k === o.k ? "Put back" : (item ? "Swap for " : "") + PIECES[o.k].name); if (o.type === "sew") return base ? p.item.q === 2 ? "Couture finish done" : k(B, "Hold to stitch") : item ? "" : "Bring a garment to stitch"; if (o.type === "dye") return base ? k(B, p.item.d < 0 ? "Dip in dye" : `${DYES[p.item.d].name}. Next dye`) : item ? "" : "Bring a garment to dye";
    if (o.type === "model") { const l = s.looks[o.slot]; return item ? k(A, `Dress ${versus ? "your look" : "look " + (o.slot + 1)}`) : l.base ? k(A, "Take garment off") : SLOTS.some(slot => l[slot]) ? k(A, "Take accessory off") : ""; } return item ? k(A, s.table.includes(null) ? "Leave on table" : "Swap on table") : s.table.some(Boolean) ? k(A, "Pick up") : "";
  }
  return {
    el, say,
    update(s, project, mode, tick = s.t, shot = Infinity) {
      const on = mode === "play" || mode === "paused"; set(el, "hidden", !on || s.phase === "ended"); if (reducedMotion && until && performance.now() >= until) { until = 0; n.say.classList.remove("go"); } if (!on) return; const th = THEMES[s.themes[s.round]], left = Math.max(0, LENGTH[s.phase] - s.t), back = s.phase === "atelier", show = s.phase === "catwalk", end = s.phase === "judging";
      // Measure before a new card appears, including the first frame after
      // resuming. The shell moves audio to a second row on narrow screens.
      if (!drop || mode !== lastMode || s.phase !== lastPhase || performance.now() - dropAt > 900) {
        lastMode = mode;
        lastPhase = s.phase;
        dropAt = performance.now();
        const stage = parent.getBoundingClientRect();
        const box = selector => parent.querySelector(selector)?.getBoundingClientRect();
        const edge = selector => box(selector)?.bottom ?? stage.top;
        const bottom = Math.max(edge(".hudtop,.scorebar"), edge("#stats"), edge("#progress"), edge("#audio"));
        bounds = runwayBounds(stage, bottom, box("#stick"), box(".pedals"));
        const next = Object.values(bounds).join();
        if (next !== drop) {
          drop = next;
          track = {};
          for (const [name, value] of Object.entries(bounds)) el.style.setProperty("--" + name, value + "px");
        }
      }
      const cover = show && shot >= 0 && shot < 97;
      if (cover !== coverVisible) {
        coverVisible = cover;
        frame.hidden = !cover;
        if (cover) n.say.classList.remove("go");
      }
      set(shutter, "hidden", !cover || shot >= 9);
      if (cover && shot < 9) shutter.style.opacity = (1 - shot / 9) ** 2;
      // Cut cleanly back to the show. Fading the full-screen gilded border
      // forced the compositor to blend another canvas-sized layer every frame.
      set(n.brief, "hidden", !back); set(n.back, "hidden", !back); set(n.show, "hidden", !show || cover); set(n.judges, "hidden", !end);
      if (themeKey !== th) {
        themeKey = th; n.title.textContent = `${th.name} · ${s.round + 1}/${ROUNDS}`;
        const group = (title, items) => `<label>${title}<span>${items.join("")}</span></label>`;
        n.recipe.innerHTML = [
          group("Palette", th.dyes.map(d => `<i style="background:${DYES[d].hex}"></i>`)),
          group("Silhouette", th.bases.map(icon)),
          group("Accessories", SLOTS.map(k => icon(th.wants[k]))),
        ].join("<em></em>");
      }
      const sec = back ? Math.ceil(left / 60) : 45;
      if (lastSec !== sec) {
        lastSec = sec; n.sec.textContent = String(sec);
        n.clock.style.setProperty("--p", (sec / 45 * 100).toFixed(1) + "%");
        n.clock.classList.toggle("hot", sec <= 10);
      }
      let overlap = false, changed = false;
      if (back) for (let i = 0; i < 2; i++) {
        const p = s.players[i], l = s.looks[i], prev = previous[i], box = n.looks[i];
        if (prev.theme !== th || prev.base !== l.base || prev.head !== l.head || prev.neck !== l.neck ||
            prev.feet !== l.feet || prev.back !== l.back || prev.harmony !== s.harmony) {
          Object.assign(prev, l); prev.theme = th; prev.harmony = s.harmony;
          const score = scoreLook(l, th), match = prev.match = matches(l, th);
          changed = true;
          const badges = box.querySelectorAll(".checks b");
          badges[0].classList.toggle("done", match.palette);
          badges[1].classList.toggle("done", match.cut);
          badges[2].classList.toggle("done", match.accessories === SLOTS.length);
          badges[2].querySelector("span").textContent = match.accessories + "/" + SLOTS.length;
          box.querySelector("span").textContent = versus ? person(i) : `Look ${i + 1}`; box.querySelector("b").textContent = score.total + (s.harmony ? " + Duo" : ""); box.querySelector(".bar i").style.transform = `scaleX(${score.total / 100})`; const b = l.base, cells = box.querySelectorAll(".slots span"); cells[0].className = b ? th.bases.includes(b.k) ? "on" : "off" : ""; cells[0].innerHTML = icon(b?.k ?? th.bases[i && !versus ? 1 : 0]) + (b?.d >= 0 ? `<u style="background:${DYES[b.d].hex}"></u>` : "") + (b?.q ? `<s>${b.q === 2 ? "★★" : "★"}</s>` : ""); SLOTS.forEach((k, j) => { cells[j + 1].className = l[k] ? l[k] === th.wants[k] ? "on" : "off" : ""; cells[j + 1].innerHTML = icon(l[k] ?? th.wants[k]); }); }
        const tip = n.tips[i], cache = lastPrompt[i], labels = keys(i);
        if (cache.dirty || cache.focus !== p.focus || cache.item !== p.item || cache.sewing !== !!p.sew ||
            cache.ai !== p.ai || cache.labels !== labels) {
          cache.text = mine(i) && !p.ai ? prompt(s, p, labels) : "";
          cache.focus = p.focus; cache.item = p.item; cache.sewing = !!p.sew;
          cache.ai = p.ai; cache.labels = labels; cache.dirty = false;
        }
        const text = cache.text;
        set(tip, "hidden", !text); if (!text) continue;
        if (tipText[i] !== text) cache.width = 0;
        if (text === "sew") { if (tipText[i] !== "sew") tip.innerHTML = `<div class="gauge"><u style="left:${s.gold[0] * 100}%;width:${(s.gold[1] - s.gold[0]) * 100}%"></u><i></i></div>Let go on gold`; tip.querySelector("i").style.left = `calc(${Math.min(100, p.sew)}% - 2px)`; } else if (tipText[i] !== text) tip.innerHTML = text; tipText[i] = text;
        const [x, y] = project(i), w = cache.width ||= tip.offsetWidth;
        const short = parent.clientHeight <= 520;
        // In landscape a stylist at a side rack can stand directly above
        // a thumb. Keep even the wider sewing gauge between the controls.
        const inset = short ? bounds.center - bounds.gap / 2 : 6;
        const limit = short ? inset + bounds.gap : parent.clientWidth - 6;
        const left = Math.max(inset, Math.min(limit - w, x - w / 2));
        const low = bounds.bar + (short ? 68 : 4);
        const high = parent.clientHeight - (short ? 90 : bounds.floor + 38);
        let top = Math.max(low, Math.min(high, y - 30));
        if (overlap && Math.abs(top - near[1]) < 36 && left < near[0] + near[2] + 6 && left + w + 6 > near[0])
          top = near[1] - 38 >= low ? near[1] - 38 : near[1] + 38;
        overlap = true; near[0] = left; near[1] = top; near[2] = w; moveTips[i](left, top);
      }
      if (back && !versus) {
        // Camera follow is subpixel most frames. Keep the badge on the
        // device grid and avoid invalidating its layer while it stays put.
        const point = project("duo"), x = Math.round(point[0]), y = Math.round(point[1]);
        if (meterX !== x || meterY !== y) {
          moveMeter(x, y); meterX = x; meterY = y;
        }
        if (changed) {
          const [a, b] = previous.map(p => p.match);
          const same = a.palette && b.palette && s.looks[0].base.d === s.looks[1].base.d;
          const steps = [a.cut, a.palette, b.palette && !same, b.cut];
          segments.forEach((node, i) => node.classList.toggle("done", steps[i]));
          meter.classList.toggle("match", s.harmony);
          hint.textContent = s.harmony ? "✓ Matched" : !a.cut || !b.cut ? "Match both silhouettes" : "Use two different dyes";
        }
      }
      if ((show || s.phase === "change") && round !== s.round) { round = s.round; for (const l of n.lanes) l.querySelectorAll(".cue").forEach((c) => c.remove()); cueNodes = n.lanes.map((l) => s.cues[s.round].map((c) => { const d = document.createElement("div"); d.className = "cue" + (c.kind === 6 ? " big" : ""); d.innerHTML = cueIcon(c.kind); d.hidden = true; l.insertBefore(d, l.lastElementChild); return { node: d, move: mover(d) }; })); n.lanes.forEach((l) => { l.querySelector("p span").textContent = ""; l.querySelector("p b").textContent = ""; }); }
      if (show && !cover) {
        if (!track.wide) { const o = n.lanes[0].querySelector(".ring"); track = { wide: n.lanes[0].clientWidth, ring: o.offsetLeft + o.offsetWidth / 2, end: n.lanes[0].querySelector("p").offsetLeft }; } const { ring } = track, speed = (track.end - ring) / 200;
        for (let i = 0; i < 2; i++) {
          const p = s.players[i], h = hypes[i];
          let due = false;
          for (let k = 0; k < cueNodes[i].length; k++) {
            const cue = cueNodes[i][k], d = cue.node, away = s.cues[s.round][k].t - tick, g = p.hits[k];
            const gone = away > 215 || away < -40 || g > 0;
            set(d, "hidden", gone);
            if (gone) continue;
            if (g === undefined && Math.abs(away) <= s.window[0]) due = true;
            cue.move(ring + away * speed);
            d.classList.toggle("g0", g === 0);
          }
          h.ring.classList.toggle("due", due);
          const value = Math.round(p.hype);
          if (value !== h.value) {
            h.value = value; h.number.textContent = value + "%"; h.bar.style.transform = `scaleX(${value / 100})`;
          }
        }
      }
      if (end) { const r = s.results[s.round]; if (r && judged !== r) { judged = r; n.judges.innerHTML = r.cards.map((c, i) => `<section class="card"><h3>${versus ? person(i) : `Look ${i + 1}, ${person(i)}`}<span>+${c.points.toLocaleString("en-US")}</span></h3><dl>${c.stars.map((v, j) => `<dt>${j === 2 && !versus ? "Harmony" : JUDGES[j]}</dt><dd>${[1, 2, 3, 4, 5].map((q) => `<i class="${q <= v ? "y" : ""}" style="--n:${q + j * 3}">${cueIcon(4)}</i>`).join("")}</dd>`).join("")}</dl>${c.prestige ? `<em>Prestige unlocked: ${c.prestige}</em>` : ""}</section>`).join(""); } } else judged = null;
    },
    event(e, s) {
      lastPrompt[0].dirty = lastPrompt[1].dirty = true;
      const th = THEMES[s.themes[s.round]];
      if (e.t === "phase" && e.phase === "intro") say(th.name, th.line, 2.4); if (e.t === "phase" && e.phase === "atelier") say("Backstage", versus ? "45 seconds to outdress your rival" : "45 seconds to dress both looks", 1.5); if (e.t === "phase" && e.phase === "catwalk") say("Showtime", "Hit each pose as it reaches the ring", 1.8);
      if (e.t === "early") say("Curtain early", `${e.secs} seconds banked`, 1.9); if (e.t === "stitch" && e.q === 2 && mine(e.slot) && !s.players[e.slot].ai) say("Couture stitch", "", 1); if (e.t === "hurry" && e.left <= 10) say(String(e.left), e.left === 10 ? "Seconds to curtain" : "", .95); if (e.t === "sync" && e.last && reducedMotion) say("Duo Finale", "Perfectly together", 1.8); if (e.t === "judges") say(e.harmony ? "In harmony" : "The judges", "", 1.2);
      if (e.t === "hit" || e.t === "miss") { const l = n.lanes[e.slot], r = l.querySelector(".ring"), p = s.players[e.slot]; if (e.t === "hit") { r.classList.add("hit"); } l.querySelector("p span").innerHTML = GRADE[e.grade ?? 0] + (e.t === "hit" ? `<i> ${NAMES[e.kind].toLowerCase()}</i>` : ""); l.querySelector("p b").textContent = p.combo > 1 ? `×${p.combo}` : ""; }
    },
    reset() { coverVisible = false; frame.hidden = shutter.hidden = true; round = -1; themeKey = ""; judged = null; previous[0].theme = previous[1].theme = null; lastPrompt[0].dirty = lastPrompt[1].dirty = true; tipText.fill(""); n.say.classList.remove("go"); },
    dispose() {
      observer.disconnect();
      window.removeEventListener("resize", remeasure);
      window.removeEventListener("gamepadconnected", refreshPads);
      window.removeEventListener("gamepaddisconnected", refreshPads);
      el.remove();
    },
  };
}
