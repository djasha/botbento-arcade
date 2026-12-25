import { padBadge, padCount, padFamily, readPad } from "../../gamepad.js";
import { css as bookCss, createBook } from "./book.js";
import { dailies, dailyOf, lookNames, machines, offer, recipes, shelves, wings } from "./campaign.js";
import { path } from "./hud.js";
import { plated } from "./assets.js";
import { icon, portrait } from "./icons.js";

// The bistro's paper menus: the mode switch on the start screen, the story
// card, the upgrade panel and one slim strip of controls. All of it lives in
// one element beside the canvas and reads the simulation. Clicks go through
// `act`, because only buttons may change a recorded run.
const css = `
.bk{position:absolute;inset:0;z-index:1;pointer-events:none;color:#272035;font-family:inherit;letter-spacing:-.01em;--ink:#272035;--paper:#fff7df;--line:#e9d5ac;--night:#312643;--mint:#36d7b4;--gold:#ffca4d;--red:#d94732}
.bk [hidden]{display:none!important}
.stage:has(.bk) .hudtop{pointer-events:none}
.stage:has(.bk) .hudtop>*{pointer-events:auto}
.bk canvas{display:block;flex:none}
.bk button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;pointer-events:auto;touch-action:manipulation;min-width:44px;min-height:44px;letter-spacing:inherit}
.bk :is(p,h2,h3,b,strong,small,em,span){color:inherit;letter-spacing:inherit}
.bk .bk-pill{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 13px 0 9px;border-radius:17px;background:#312643eb;color:#fff7df;font-size:13px;font-weight:680;white-space:nowrap;font-variant-numeric:tabular-nums;box-shadow:0 3px 0 #1d172a}
.bk .bk-pill i{font-style:normal;opacity:.45}
.bk .bk-pill em{font-style:normal;color:#7ff0cf}
.bk .bk-ready{position:absolute;top:var(--top);left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:9px}
.bk .bk-modes{display:flex;padding:4px;border-radius:22px;background:#fff7df;box-shadow:0 4px 0 #1d172a66,0 10px 30px #1d172a33}
.bk .bk-modes button{height:44px;line-height:1;padding:0 15px;border-radius:18px;font-size:14px;font-weight:720;display:flex;align-items:center;gap:7px;white-space:nowrap}
.bk .bk-modes button[aria-pressed=true]{background:var(--red);color:#fff7df;box-shadow:inset 0 -3px 0 #0002}
.bk .bk-ready .bk-pill{pointer-events:auto}
.bk .bk-play{position:absolute;top:calc(var(--top) + 6px);left:0}
.bk .bk-strip{position:absolute;left:50%;bottom:var(--bottom);transform:translateX(-50%);display:flex;align-items:center;justify-content:center;gap:6px;width:max-content;max-width:calc(100vw - 32px)}
.bk .bk-tips{display:flex;flex-direction:column;gap:4px;padding:7px 14px;border-radius:19px;background:#312643eb;color:#fff7df;font-size:13px;font-weight:620;box-shadow:0 3px 0 #1d172a;min-width:0}
.bk .bk-tips p{margin:0;display:flex;align-items:center;justify-content:center;gap:5px 12px;flex-wrap:wrap;line-height:1.3}
.bk .bk-tips span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.bk .bk-tips b{font-size:12px;color:#ffca4d;min-width:19px}
.bk .bk-tips .say{font-size:14px;font-weight:700;color:#ffe9b8;text-align:center}
.bk kbd{font:750 11px/1 ui-rounded,system-ui,sans-serif;display:inline-flex;align-items:center;justify-content:center;min-width:21px;height:21px;padding:0 6px;border-radius:7px;background:#fff7df;color:#272035;box-shadow:0 2px 0 #b59f78}
.bk kbd.pad{border-radius:11px;background:#ffca4d;box-shadow:0 2px 0 #b98419}
.bk .bk-round{flex:none;width:44px;height:44px;padding:0;display:flex;align-items:center;justify-content:center;border-radius:18px;background:#312643eb!important;color:#fff7df!important;font-size:19px!important;line-height:1!important;font-weight:760!important;box-shadow:0 3px 0 #1d172a}
.bk .bk-book{flex:none;white-space:nowrap;height:44px;padding:0 15px 0 10px;border-radius:22px;background:#d94732!important;color:#fff7df!important;font-size:14px!important;font-weight:740!important;display:flex;align-items:center;gap:7px;box-shadow:0 3px 0 #8c2a1d}
.bk .bk-card{position:absolute;left:50%;bottom:calc(var(--bottom) + 84px);transform:translateX(-50%);width:min(560px,calc(100vw - 28px));box-sizing:border-box;display:flex;align-items:center;gap:15px;padding:14px 18px 14px 14px!important;border-radius:26px;background:#fff7df!important;text-align:left;box-shadow:0 5px 0 #c9a56b,0 18px 50px #1d172a66;animation:bk-up .34s cubic-bezier(.2,1.3,.4,1)}
.bk .bk-card canvas{border-radius:22px;background:#ffe3b0}
.bk .bk-card h3{margin:0 0 3px;font-size:19px;line-height:1.15;font-weight:780;letter-spacing:-.02em}
.bk .bk-card p{margin:0;font-size:15px;line-height:1.35;font-weight:560}
.bk .bk-card small{display:flex;gap:5px;align-items:center;margin-top:7px;font-size:12px;font-weight:700;color:#8a6a3c}
.bk .bk-event{display:flex;align-items:center;gap:9px;margin-top:9px;padding:6px 12px 6px 8px;border-radius:15px;background:#ffe6a6}
.bk .bk-card .bk-event canvas{background:none;border-radius:0}
.bk .bk-event strong{display:block;font-size:14px;line-height:1.2;font-weight:780}
.bk .bk-event span{display:block;font-size:12.5px;line-height:1.25;font-weight:620;color:#6b4a1c}
.bk .bk-next{display:inline-flex;align-items:center;gap:5px;margin-left:6px;padding:2px 10px 2px 5px;border-radius:13px;background:#ffe6a6;white-space:nowrap}
.bk .bk-shop{position:absolute;inset:0;background:#1d172a99;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:calc(var(--top) + 54px) 12px 12px;box-sizing:border-box;animation:bk-in .2s}
.bk .bk-sheet{width:min(960px,100%);max-height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(5px,1.1vh,10px);padding:clamp(9px,1.9vh,18px) clamp(10px,2vw,22px);border-radius:28px;background:#fff7df;box-shadow:0 6px 0 #c9a56b,0 24px 70px #1d172a99;overflow:auto;scrollbar-width:none}
.bk .bk-list{display:flex;flex-direction:column;gap:inherit}
.bk .bk-head{display:flex;align-items:center;justify-content:space-between;gap:8px 14px;flex-wrap:wrap}
.bk .bk-head h2{margin:0;font-size:clamp(18px,3.4vh,26px);line-height:1.1;font-weight:800;letter-spacing:-.03em}
.bk .bk-head p{margin:2px 0 0;font-size:13.5px;font-weight:620;color:#7b5b38}
.bk .bk-row{display:flex;flex-shrink:0;align-items:stretch;gap:clamp(5px,.8vw,9px)}
.bk .bk-row>b{flex:none;width:74px;display:flex;align-items:center;font-size:12.5px;line-height:1.15;font-weight:780;color:#8a6a3c}
.bk .bk-item{position:relative;flex:1 1 0;min-width:0;display:flex;align-items:center;gap:9px;min-height:clamp(44px,8.6vh,64px);padding:4px 9px!important;border-radius:17px;background:#fffdf4!important;box-shadow:inset 0 0 0 2px #e9d5ac;text-align:left}
.bk .bk-item div{min-width:0;flex:1}
.bk .bk-item strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12.5px;line-height:1.14;font-weight:740}
.bk .bk-item em{display:flex;align-items:center;gap:3px;margin-top:3px;line-height:1.1;font-style:normal;font-size:12.5px;font-weight:760;color:#8a5a12;font-variant-numeric:tabular-nums}
.bk .bk-item[data-state=owned]{background:#dff5e6!important;box-shadow:inset 0 0 0 2px #a9dfc0}
.bk .bk-item[data-state=owned] em{color:#0a7a5c}
.bk .bk-item[data-state=poor] em{color:#a08b6c}
.bk .bk-item[data-state=locked]{background:#f3e8cf!important}
.bk .bk-item[data-state=locked]>canvas,.bk-item[data-state=locked] strong{opacity:.45}
.bk .bk-item[data-state=locked] em{color:#a08b6c}
.bk [data-at~="0"]{outline:3px solid var(--p0);outline-offset:2px}
.bk [data-at~="1"]{outline:3px solid var(--p1);outline-offset:2px}
.bk [data-at="0 1"]{outline-color:var(--p0);box-shadow:0 0 0 8px var(--p1)}
.bk .bk-foot{display:flex;align-items:center;gap:10px}
.bk .bk-foot .bk-say{flex:1;min-width:0;min-height:36px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13.5px;line-height:1.25;font-weight:640;color:#5d4630}
.bk .bk-reset{flex:none;height:44px;padding:0 13px;border-radius:15px;font-size:12.5px!important;font-weight:720!important;color:#8a6a3c!important;box-shadow:inset 0 0 0 2px #e9d5ac}
.bk .bk-reset[data-sure]{background:#d94732!important;color:#fff!important;box-shadow:none}
.bk .bk-go{flex:none;height:48px;padding:0 24px;border-radius:24px;background:#d94732!important;color:#fff7df!important;font-size:16px!important;font-weight:780!important;box-shadow:0 4px 0 #8c2a1d}
@keyframes bk-up{from{opacity:0;transform:translate(-50%,26px) scale(.96)}}
@keyframes bk-in{from{opacity:0}}
@media(prefers-reduced-motion:reduce){.bk *{animation:none!important}}
.stage:has(.bk[data-phase=shop]) :is(#pad,#progress,#stats){visibility:hidden}
.stage:has(.bk[data-phase=card]) :is(#pad,#progress){visibility:hidden}
@media(max-width:760px){
.bk .bk-ready{top:calc(var(--top) + 52px);width:calc(100vw - 24px)}
.bk .bk-modes button{padding:0 8px;gap:4px;font-size:13px}
.bk .bk-row>b{display:none}
.bk .bk-row{flex-wrap:wrap}
.bk .bk-item{flex:1 1 calc(50% - 6px);min-height:44px}
.bk .bk-row[data-row="1"] .bk-item{padding:3px 6px!important;gap:5px}
.bk .bk-item strong{-webkit-line-clamp:3}
.bk .bk-row[data-row="1"] strong{font-size:11px}
.bk .bk-play{top:calc(var(--top) + 67px);left:14px!important}
.bk .bk-shop{padding-top:calc(var(--top) + 76px)}
.bk .bk-item{padding-block:2px!important}
.bk .bk-sheet{border-radius:22px;gap:6px;padding-block:10px}
.bk .bk-list{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;touch-action:pan-y;padding:9px;margin:-5px -9px;scroll-padding:9px}
.bk .bk-head,.bk .bk-foot{flex-shrink:0}
.bk .bk-item>canvas{width:28px!important;height:28px!important}
.bk .bk-item strong,.bk .bk-item em{font-size:11.5px}
.bk .bk-tips p{gap:4px 7px}
.bk .bk-tips kbd{box-sizing:border-box;padding:0 4px}
.bk .bk-head{gap:4px 10px}
.bk .bk-foot{flex-wrap:wrap;gap:6px 10px}.bk .bk-foot .bk-say{order:-1;flex-basis:100%}
.bk .bk-go{flex:1;padding:0 12px;white-space:nowrap}
.bk .bk-strip{bottom:var(--pad-clearance,calc(var(--bottom) + 144px));flex-wrap:wrap}
.bk .bk-tips{order:-1;flex-basis:100%}
.bk .bk-tips{padding:6px 11px;font-size:12px}
.bk .bk-tips .say{font-size:13px}
.bk .bk-card{bottom:calc(var(--bottom) + 124px)}
}
@media(max-width:760px) and (max-height:760px){
.stage:has(.bk) .launch :is(.eyeline,h1+p){display:none}
}
@media(max-height:480px){
.bk .bk-shop{padding:6px 8px}
.bk .bk-sheet{gap:6px;padding:9px 11px;border-radius:19px}
.bk .bk-item{min-height:44px;height:12.4vh;padding:0 7px!important;border-radius:11px}
.bk .bk-item>canvas{width:26px!important;height:26px!important}
.bk .bk-item strong{font-size:11px;line-height:1.08}.bk .bk-item em{font-size:11.5px;margin-top:1px}
.bk .bk-row>b{width:62px;font-size:11.5px}
.bk .bk-book{width:44px;padding:0;justify-content:center}.bk .bk-book span{display:none}
.bk .bk-tips{font-size:12px;padding:6px 11px}.bk .bk-tips .say{font-size:12.5px}
.bk .bk-head h2{font-size:16px}.bk .bk-head p{display:none}
.bk .bk-go{height:44px;font-size:14px!important}
.bk .bk-foot .bk-say{min-height:0;font-size:12px}
.bk .bk-ready{top:var(--top);gap:6px}
.bk .bk-ready .bk-pill{display:none}
.bk .bk-list{min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:7px;margin:-5px;scroll-padding:7px}
.bk .bk-head,.bk .bk-foot{flex:none}
.stage:has(.bk[data-phase=shop]) .hudtop{visibility:hidden}
.stage:has(.bk) .launch :is(.eyeline,h1+p){display:none}
.bk .bk-card{bottom:12px;padding:9px 14px 9px 9px!important}
.bk .bk-event{margin-top:5px;padding-block:3px}
.bk .bk-strip{bottom:max(env(safe-area-inset-bottom),8px);flex-wrap:nowrap}.bk .bk-tips{order:0;flex-basis:auto}
.bk .bk-tips{gap:2px;padding:4px 10px;font-size:11px}
.bk .bk-tips kbd{height:17px}
.bk .bk-tips p{gap:3px 6px}
.bk .bk-tips span:first-of-type{display:none}
.bk .bk-tips .say{font-size:12px}
.bk .bk-item em{font-size:10.5px}
}`;

const NAMES = { momo: "Chef Momo", yuzu: "Chef Yuzu", kuma: "Chef Kuma", hana: "Chef Hana" };
const ROWS = ["Territory", "Machines", "Recipes", "Gourmet"];
const known = { ...machines, ...wings, ...recipes };
const count = (n) => n.toLocaleString("en-US");

export function createPanel(view, { state, players, you, online, local, live, guest, save, act, pick }) {
  const stage = view?.parentElement;
  if (!stage?.classList.contains("stage") || typeof document === "undefined") return null;
  const grand = !!state.camp,
    cozy = state.mode === "cozy";
  const el = (tag, cls, parent, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    parent?.append(node);
    return node;
  };
  const root = el("div", "bk");
  el("style", "", root).textContent = css + bookCss;
  players.forEach((p, i) => root.style.setProperty("--p" + i, p.accent));
  const life = new AbortController(),
    { signal } = life;
  // A press must not take the focus: Space and Enter still belong to the game.
  const tap = (node, fn) => {
    node.type = "button";
    node.addEventListener("pointerdown", (e) => e.preventDefault(), { signal });
    node.addEventListener("click", (e) => (e.stopPropagation(), fn()), { signal });
    return node;
  };
  function pic(parent, key, size, paint = icon) {
    const c = el("canvas", "", parent),
      ratio = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.round(size * ratio);
    c.style.width = c.style.height = size + "px";
    c.setAttribute("aria-hidden", "true");
    const ctx = c.getContext("2d");
    ctx.scale(ratio, ratio);
    if (paint === icon) icon(ctx, key, size / 2, size / 2, size * 0.94);
    else paint(ctx, key, size / 2, size / 2, size);
    return c;
  }
  /** Day X · Coins · Stars · Saved, in one glance. */
  function pill(parent, tag = "div") {
    const node = el(tag, "bk-pill", parent);
    let day, coins, stars, saved;
    return {
      node,
      set(camp, note, live = 0) {
        if (day === camp.day && coins === camp.coins + live && stars === camp.stars && saved === note) return;
        day = camp.day;
        coins = camp.coins + live;
        stars = camp.stars;
        saved = note;
        node.replaceChildren();
        el("span", "", node, "Day " + camp.day);
        el("i", "", node, "·");
        pic(node, "coin", 17);
        el("span", "", node, count(camp.coins + live));
        el("i", "", node, "·");
        pic(node, "star", 17);
        el("span", "", node, String(camp.stars));
        el("i", "", node, "·");
        el("em", "", node, note);
        node.setAttribute("aria-label", "Day " + camp.day + ", " + (camp.coins + live) + " coins, " + camp.stars + " stars. " + note);
      },
    };
  }

  // ---- Start screen ----
  const ready = el("div", "bk-ready", root);
  let readyPill;
  if (live && !online) {
    const modes = el("div", "bk-modes", ready);
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-label", "Mode");
    for (const [id, name, art] of [["story", "Story", "desk"], ["rush", "Classic Rush", "wok"], ["cozy", "Cozy", "shiso"]]) {
      const b = tap(el("button", "", modes), () => state.mode !== id && pick(id));
      pic(b, art, 22);
      b.append(name);
      b.setAttribute("aria-pressed", String(state.mode === id));
    }
    readyPill = pill(ready, "button");
    tap(readyPill.node, () => !grand && pick(save.load()?.mode ?? "story"));
  } else if (grand) readyPill = pill(ready);

  // ---- During a shift ----
  const play = el("div", "bk-play", root),
    playPill = pill(play);
  const strip = el("div", "bk-strip", root),
    book = cozy ? tap(el("button", "bk-book", strip), () => act("bistro")) : null;
  if (book) {
    pic(book, "desk", 26);
    el("span", "", book, "Bistro");
    book.setAttribute("aria-label", "Open the Bistro book");
  }
  const tips = el("div", "bk-tips", strip),
    toggle = tap(el("button", "bk-round", strip, "?"), () => guide(!save.guide));
  toggle.setAttribute("aria-label", "Show or hide the controls");
  const cookbook = createBook({ stage, root, strip, before: toggle, el, tap, pic, state, online, live, signal });
  function guide(on) {
    save.guide = on;
    code = "";
  }
  window.addEventListener("keydown", (e) => {
    if (e.isTrusted) device = "keys";
    if (e.code === "KeyH" && !e.repeat && stage.dataset.mode === "play" && !e.target.closest?.("input,textarea")) guide(!save.guide);
  }, { signal });
  window.addEventListener("pointerdown", (e) => (device = e.pointerType === "touch" ? "touch" : device), { signal });
  window.addEventListener("resize", () => (layoutDirty = true, code = ""), { signal });
  let device = globalThis.matchMedia?.("(pointer:coarse)").matches ? "touch" : "keys",
    code = "",
    fresh = true;
  const key = (parent, text, pad) => el("kbd", pad ? "pad" : "", parent, text);
  // Which physical buttons each seat has right now.
  function seat(player) {
    const pads = padCount(),
      index = local ? (pads > 1 ? player : pads && player === 1 ? 0 : -1) : pads ? 0 : -1;
    const p = index >= 0 ? readPad(index, { triggers: "buttons", out: {} }) : null;
    if (p && (local || device === "pad" || document.documentElement.dataset.inputMode === "gamepad" || p.x || p.y || p.action || p.alt)) {
      if (!local) device = "pad";
      const family = padFamily(p.id);
      return ["Stick", padBadge("action", family), padBadge("alt", family), family];
    }
    if (local && (player || device !== "touch")) return player ? ["↑←↓→", "N", "M"] : ["WASD", "F", "G"];
    return device === "touch" ? ["Stick", "Pick / Plate", "Prep / Toss", ""] : ["WASD", "Space", "Shift"];
  }
  function line(parent, who, [move, action, alt, family], words) {
    const row = el("p", "", parent);
    if (who) el("b", "", row, who);
    for (const [keys, text] of [[[move], "Walk"], [[action], words[0]], [[alt], words[1]]]) {
      const cell = el("span", "", row);
      for (const k of keys) key(cell, k, family);
      cell.append(text);
    }
    return row;
  }
  function controls(hint) {
    if (!fresh) return;
    fresh = false;
    const on = save.guide,
      seats = local ? [seat(0), seat(1)] : [seat(0)];
    cookbook.sense(device, (seats[0][3] || seats[1]?.[3]) ?? "");
    const next = [on, hint, seats.join(), device].join("|");
    if (next === code) return;
    code = next;
    tips.replaceChildren();
    if (hint) el("p", "say", tips, hint);
    // Small screens show one thing at a time. The touch buttons name themselves.
    const small = stage.clientWidth < 1000 || stage.clientHeight < 480;
    if (on && !(small && hint)) {
      const words = small || local ? ["Pick", "Prep · Toss"] : cozy && stage.clientWidth < 1440 ? ["Pick · Garden", "Prep · Toss"] : [grand ? "Pick · Plate · Garden" : "Pick · Plate", "Hold: Prep · Tap: Toss"];
      if (small && device === "touch") el("p", "say", tips, "Hold Prep · Tap to toss");
      else seats.forEach((s, i) => line(tips, local ? "P" + (i + 1) : "", s, words));
    }
    tips.hidden = !tips.childElementCount;
    toggle.textContent = on ? "×" : "?";
    toggle.setAttribute("aria-expanded", String(on));
  }

  // ---- Story card ----
  const card = tap(el("button", "bk-card", root), () => act("skip"));
  card.hidden = true;
  let told = null;
  function story() {
    if (state.card === told) return;
    told = state.card;
    card.hidden = !told;
    if (!told) return;
    card.replaceChildren();
    pic(card, told.who, 84, portrait);
    const body = el("div", "", card);
    el("h3", "", body, told.title);
    el("p", "", body, told.text);
    // What makes today different, right under the morning's words.
    const event = dailies[state.daily];
    if (event) {
      const row = el("div", "bk-event", body);
      pic(row, state.daily, 34);
      const words = el("div", "", row);
      el("strong", "", words, event.name);
      el("span", "", words, event.line);
    }
    const go = el("small", "", body);
    const [, action, , family] = seat(0);
    key(go, action, family);
    go.append(NAMES[told.who] + (cozy ? " · Open the doors" : " · Start day " + state.camp.day));
    for (const animation of card.getAnimations()) animation.currentTime = 0;
  }

  // ---- The bistro panel ----
  const shop = el("div", "bk-shop", root),
    sheet = el("div", "bk-sheet", shop);
  shop.hidden = true;
  shop.setAttribute("role", "dialog");
  shop.setAttribute("aria-label", "Bistro upgrades");
  const head = el("div", "bk-head", sheet),
    intro = el("div", "", head),
    title = el("h2", "", intro),
    summary = el("p", "", intro),
    purse = pill(head);
  const list = el("div", "bk-list", sheet);
  const items = new Map();
  for (const [row, ids] of shelves.slice(0, -1).entries()) {
    const line = el("div", "bk-row", list);
    line.dataset.row = row;
    el("b", "", line, ROWS[row]);
    for (const id of ids) {
      const node = tap(el("button", "bk-item", line), () => act(id));
      node.tabIndex = -1;
      pic(node, recipes[id] ? plated(id) : id, 40);
      const body = el("div", "", node);
      el("strong", "", body, id === "bed" ? "Garden Bed" : (known[id].short ?? known[id].name));
      items.set(id, { node, price: el("em", "", body), code: "" });
    }
  }
  const foot = el("div", "bk-foot", sheet),
    resetButton = tap(el("button", "bk-reset", foot, "Reset Campaign"), () => act("reset")),
    say = el("div", "bk-say", foot),
    go = tap(el("button", "bk-go", foot), () => act("go"));
  items.set("reset", { node: resetButton });
  items.set("go", { node: go });
  let shown = "", browsing = 0, lastAt = [];
  function describe(id) {
    say.replaceChildren();
    const s = offer(state.camp, id);
    if (state.shop.confirm) return say.append("Start over from Day 1? Your bistro goes, your outfits stay. Choose it again to confirm.");
    if (id === "go") {
      const [move, action, alt, family] = seat(local ? browsing : 0);
      key(say, move, family), say.append("Browse");
      key(say, action, family), say.append("Buy");
      key(say, alt, family), say.append(cozy || family ? "Close" : "Jump to start");
      if (!cozy && !state.last) {
        const event = dailyOf(state.camp.day),
          note = el("span", "bk-next", say);
        pic(note, event, 20);
        note.append("Next: " + dailies[event].name);
      }
      return;
    }
    if (id === "reset") return say.append(guest ? "Only the host can reset this bistro." : "Begin a brand new bistro. Asks once more first.");
    if (recipes[id]) {
      for (const [i, part] of recipes[id].needs.entries()) {
        if (i) say.append("+");
        const { raw, tools } = path(part);
        for (const k of [raw, ...tools]) pic(say, k, k === raw ? 25 : 18);
      }
      return say.append(s.why ? " " + s.why : " Pays about " + Math.round(recipes[id].value / 10) + " coins");
    }
    say.append((id === "bed" ? "Plant, water and pick. Fresh dishes pay +50%." : known[id].line + ".") + (s.why ? " " + s.why + "." : ""));
  }
  function market() {
    const open = state.phase === "shop";
    if (shop.hidden === open) shop.hidden = !open;
    if (!open) { shown = ""; lastAt.length = 0; return; }
    const { camp, today } = state,
      { cursors, confirm } = state.shop,
      both = local;
    const at = cursors.map((c) => shelves[c.row][c.col]);
    // Follow the cook who moved, even when only one row fits on screen.
    if (both && lastAt.length && at[1] !== lastAt[1]) browsing = 1;
    else if (!lastAt.length || at[0] !== lastAt[0]) browsing = 0;
    lastAt = at;
    const mine = both ? browsing : online && you === 1 ? 1 : 0;
    const next = [camp.rev, camp.coins, at.join(), confirm > 0, state.last, status(), device].join();
    if (next === shown) return;
    shown = next;
    const done = !cozy && today.day;
    title.textContent = done ? "Day " + today.day + " done! " + "★".repeat(today.stars) + "☆".repeat(3 - today.stars) : cozy ? "Your bistro" : "Bistro";
    const gifts = (today.gifts ?? []).map((id) => (id === "bed" ? "a garden bed" : recipes[id].name));
    if (done && today.look) gifts.push(lookNames[today.look]);
    summary.textContent = done
      ? count(today.coins) + (today.bonus ? " + " + today.bonus + " star bonus" : "") + (today.tips ? " + " + today.tips + " dine-in tips" : "") + " coins · " + today.served + " served" + (today.fresh ? " · " + today.fresh + " garden fresh" : "") + (gifts.length ? " · New: " + gifts.join(" and ") : "")
      : today.served + " served today. Stay as long as you like.";
    purse.set(camp, status());
    for (const [id, item] of items) {
      const seats = [];
      if (at[mine] === id) seats.push(mine);
      if (both && at[1 - mine] === id) seats.push(1 - mine);
      const code = seats.sort().join(" ");
      if (item.node.dataset.at !== code) item.node.dataset.at = code;
      if (!item.price) continue;
      const s = offer(camp, id),
        label = s.state + s.cost + s.why;
      if (item.code === label) continue;
      item.code = label;
      item.node.dataset.state = s.state;
      item.price.replaceChildren();
      if (s.state === "owned") item.price.textContent = id === "bed" ? "All planted" : "✓ Yours";
      else if (s.state === "locked") item.price.textContent = s.why.replace(/^Needs the (\w+ ?\w*).*/, "Needs $1");
      else {
        pic(item.price, "coin", 15);
        item.price.append(String(s.cost));
      }
    }
    resetButton.toggleAttribute("data-sure", confirm > 0);
    resetButton.textContent = confirm ? "Yes, start over" : "Reset Campaign";
    go.textContent = cozy ? "Back to the kitchen" : state.last ? "Save and rest" : "Start Day " + camp.day;
    describe(at[mine]);
    items.get(at[mine]).node.scrollIntoView?.({ block: "nearest" });
  }

  let note = "Saved";
  const status = () => note;
  let layoutDirty = true,
    phase = "";
  // The strip and the pill fit into what the arcade leaves free.
  function place() {
    if (!layoutDirty) return;
    layoutDirty = false;
    const box = (q) => stage.querySelector(q)?.getBoundingClientRect();
    const back = box(".hudtop > a, .hudtop > button"),
      stats = box("#stats");
    const room = back && stats?.width ? stats.left - back.right : 0,
      wide = playPill.node.offsetWidth + 24;
    const width = stage.clientWidth, origin = stage.getBoundingClientRect().left;
    const hint = stage.querySelector("#pad"),
      left = hint?.querySelector("#stick")?.getBoundingClientRect(),
      right = hint?.querySelector(".pedals")?.getBoundingClientRect();
    play.style.visibility = room > wide || width < 760 ? "" : "hidden";
    if (back) play.style.left = back.right - origin + 12 + "px";
    const center = origin + width / 2;
    const pad = hint?.getBoundingClientRect();
    if (pad?.height) root.style.setProperty("--pad-clearance", stage.getBoundingClientRect().bottom - pad.top + 12 + "px");
    if ((width > 760 || stage.clientHeight <= 480) && left?.width && right?.width) strip.style.maxWidth = 2 * Math.min(center - left.right, right.left - center) - 24 + "px";
    else strip.style.maxWidth = "";
  }
  stage.append(root);
  const resize = new ResizeObserver(() => (layoutDirty = true));
  resize.observe(stage);
  resize.observe(playPill.node);
  for (const node of stage.querySelectorAll(".hudtop > *, #stats, #stick, .pedals")) resize.observe(node);
  // The start screen stops drawing before the first frame in some cases, so
  // show the right half from CSS state rather than from a render call.
  const hideShift = () => {
    const mode = stage.dataset.mode;
    ready.hidden = mode === "play" || mode === "paused" || mode === "ended";
  };
  const watcher = new MutationObserver(() => {
    hideShift();
    if (stage.dataset.mode !== "play") layoutDirty = true;
  });
  watcher.observe(stage, { attributes: true, attributeFilter: ["data-mode"] });
  hideShift();
  return {
    /** Called once per drawn frame. `words` is the save's own state. */
    draw(mode, words, hint, stored) {
      note = words;
      const playing = mode === "play" && !state.finished;
      const now = !playing ? "" : grand ? state.phase : "play";
      if (now !== phase) {
        phase = now;
        root.dataset.phase = now;
        layoutDirty = true;
      }
      const shift = now === "play" && live;
      if (strip.hidden === shift) strip.hidden = !shift;
      const top = grand && playing && now !== "shop";
      if (play.hidden === top) play.hidden = !top;
      if (!playing) {
        ready.style.display = mode === "ready" ? "" : "none";
        if (readyPill) {
          const camp = stored ?? (grand ? state.camp : null);
          readyPill.node.hidden = !camp;
          if (camp) readyPill.set(camp, words);
        }
        if (!shop.hidden) shop.hidden = true;
        if (!card.hidden) card.hidden = true;
        told = null;
        return;
      }
      if (grand) {
        if (top) playPill.set(state.camp, words, cozy || now === "link" ? 0 : state.today.coins + state.today.tips);
        story();
        market();
      }
      if (shift) controls(hint);
      cookbook.draw();
      place();
    },
    /** Look at the controllers and the preferences again on the next frame. */
    sense: () => (fresh = true),
    reading: () => cookbook.reading,
    dispose() {
      life.abort();
      watcher.disconnect();
      resize.disconnect();
      root.remove();
    },
  };
}
