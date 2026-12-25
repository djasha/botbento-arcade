import { PAD, padBadge, watchPads } from "../../gamepad.js";
import { dishes, herbs, nextRecipe, recipes } from "./campaign.js";
import { plated } from "./assets.js";
import { path } from "./hud.js";
import { label, stages } from "./sim.js";

// The recipe book: ten cards, one glance. Reading it never touches the
// simulation. Alone or on a shared screen it presses the arcade's own Pause,
// so no tick is played or recorded. Online the other cook is still working,
// so it tucks into a corner and the shift carries on around it.

const tended = [...herbs, "matcha", "tea"];
/** What each card says. Pure data, so a test can read the book as well. */
export function recipeCards(state) {
  const { camp } = state,
    next = camp ? nextRecipe(camp, state.mode) : null,
    menu = camp ? camp.recipes : stages[state.level].menu;
  return dishes.map((id) => {
    const { name, needs, value } = recipes[id];
    const known = menu.includes(id),
      status = known ? "known" : next?.id === id ? "next" : "locked";
    let how = "";
    if (camp && status === "next") how = next.how;
    else if (camp && !known) how = nextRecipe({ ...camp, recipes: dishes.filter((k) => k !== id) }, state.mode).how;
    else if (!known) {
      const at = stages.find((s) => s.menu.includes(id));
      how = at ? "Served at " + at.name : "Cook it in Story or Cozy";
    }
    return {
      id, name, status, how,
      steps: needs.map((part) => ({ part, ...path(part) })),
      // Before time tips, fever and favorites.
      pay: camp ? value / 10 : value,
      unit: camp ? "coins" : "pts",
      fresh: !!camp && needs.some((part) => tended.includes(part)),
    };
  });
}
/** One card in words, for a screen reader. */
export function describe(card) {
  const steps = card.steps.map(({ raw, tools }) => [label(raw), ...tools.map((k) => label(k))].join(", then ")).join("; ");
  const status = card.status === "known" ? "On the menu" : (card.status === "next" ? "Next to unlock. " : "Locked. ") + card.how;
  return card.name + ". " + steps + ". Pays " + card.pay + " " + card.unit + (card.fresh ? ", 50% more when garden fresh" : "") + ". " + status + ".";
}

export const css = `
.bk .bk-recipes{flex:none;white-space:nowrap;height:44px;padding:0 9px 0 7px!important;border-radius:18px;background:#312643eb!important;color:#fff7df!important;font-size:13px!important;font-weight:720!important;display:flex;align-items:center;gap:6px;box-shadow:0 3px 0 #1d172a}
.bk .bk-recipes[aria-expanded=true]{background:#ffca4d!important;color:#272035!important;box-shadow:0 3px 0 #b98419}
.bk:has(.bk-cards[data-modal]:not([hidden])){z-index:6}
.bk .bk-cards{position:absolute;pointer-events:auto;box-sizing:border-box}
.bk .bk-cards[data-modal]{inset:0;display:flex;align-items:center;justify-content:center;padding:max(10px,var(--top)) 12px 12px;background:#1d172ab8;animation:bk-in .18s}
.bk .bk-pages{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;border-radius:28px;background:#fff7df;box-shadow:0 6px 0 #c9a56b,0 24px 70px #1d172a99}
.bk .bk-cards[data-modal] .bk-pages{width:min(1080px,100%);max-height:100%;padding:clamp(10px,2vh,20px) clamp(10px,2vw,22px)}
.bk .bk-title{display:flex;align-items:center;gap:10px;flex-shrink:0}
.bk .bk-title h2{margin:0;font-size:clamp(18px,3.2vh,25px);line-height:1.1;font-weight:800;letter-spacing:-.03em}
.bk .bk-title p{margin:2px 0 0;font-size:13px;line-height:1.25;font-weight:620;color:#7b5b38}
.bk .bk-title>div{flex:1;min-width:0}
.bk .bk-shut{flex:none;height:44px;padding:0 16px!important;border-radius:22px;background:#d94732!important;color:#fff7df!important;font-size:14px!important;font-weight:760!important;display:flex;align-items:center;gap:8px;box-shadow:0 3px 0 #8c2a1d}
.bk .bk-said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.bk .bk-grid:focus-visible{outline:3px solid #ffca4d;outline-offset:-1px;border-radius:19px}
.bk .bk-shut:focus-visible{outline:3px solid #ffca4d;outline-offset:2px}
.bk .bk-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px;margin:0;padding:3px;list-style:none;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;touch-action:pan-y}
.bk .bk-recipe{position:relative;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:6px;padding:11px 8px 10px;border-radius:19px;background:#fffdf4;box-shadow:inset 0 0 0 2px #e9d5ac;text-align:center;min-width:0}
.bk .bk-recipe>canvas{padding:7px;border-radius:50%;background:#ffe9bd}
.bk .bk-recipe strong{display:flex;align-items:center;justify-content:center;min-height:32px;font-size:13.5px;line-height:1.16;font-weight:760}
.bk .bk-steps{display:flex;flex-wrap:wrap;justify-content:center;gap:4px}
.bk .bk-steps span{display:inline-flex;align-items:center;gap:1px;height:27px;padding:0 5px;border-radius:9px;background:#f3e3c0}
.bk .bk-steps span[data-garden]{background:#dcefb9}
.bk .bk-steps i{font:800 12px/1 system-ui;color:#a37d4a}
.bk .bk-pay{display:flex;align-items:center;gap:4px;font-size:14px;line-height:1;font-weight:780;color:#8a5a12;font-variant-numeric:tabular-nums}
.bk .bk-tag{display:flex;align-items:center;justify-content:center;gap:4px;min-height:23px;margin-top:auto;padding:1px 9px;border-radius:12px;font-size:11.5px;line-height:1.15;font-weight:760}
.bk .bk-tag+.bk-tag{margin-top:0}
.bk .bk-tag[data-kind=fresh]{background:#dff5c0;color:#3f6b12}
.bk .bk-tag[data-kind=next]{background:#ffca4d;color:#4b330a}
.bk .bk-tag[data-kind=locked]{color:#8a6a3c}
.bk .bk-recipe[data-status=next]{background:#fff3cf;box-shadow:inset 0 0 0 3px #ffb52e}
.bk .bk-recipe[data-status=locked]{background:#f3e8cf}
.bk .bk-recipe[data-status=locked]>:is(canvas,.bk-steps,.bk-pay){opacity:.5}
.bk .bk-recipe[data-status=locked] strong{color:#7b6a55}
.bk .bk-flag{position:absolute;top:8px;left:9px;font-size:12px;font-weight:800;color:#0a7a5c}
.bk .bk-cards[data-tucked]{right:12px;bottom:calc(var(--bottom) + 58px);width:min(268px,calc(100vw - 24px));animation:bk-in .18s}
.bk .bk-cards[data-tucked] .bk-pages{padding:9px 9px 7px;gap:6px;border-radius:20px;background:#fff7dff5;max-height:min(420px,56vh)}
.bk .bk-cards[data-tucked] :is(.bk-title p,.bk-flag){display:none}
.bk .bk-cards[data-tucked] .bk-title h2{font-size:15px;padding-left:4px}
.bk .bk-cards[data-tucked] .bk-shut{height:44px;padding:0 11px!important;font-size:12.5px!important}
.bk .bk-cards[data-tucked] .bk-grid{grid-template-columns:1fr;gap:4px;padding:1px}
.bk .bk-cards[data-tucked] .bk-recipe{flex-direction:row;gap:7px;padding:4px 8px 4px 5px;border-radius:13px}
.bk .bk-cards[data-tucked] .bk-recipe>canvas{padding:2px;width:30px!important;height:30px!important}
.bk .bk-cards[data-tucked] .bk-recipe strong,.bk .bk-cards[data-tucked] .bk-tag{display:none}
.bk .bk-cards[data-tucked] .bk-steps{flex:1;justify-content:flex-start;gap:3px}
.bk .bk-cards[data-tucked] .bk-steps span{height:24px;padding:0 3px}
@media(max-width:900px){.bk .bk-grid{grid-template-columns:repeat(auto-fill,minmax(148px,1fr))}}
@media(max-width:760px){
.bk .bk-cards[data-modal]{padding:max(10px,env(safe-area-inset-top)) 8px max(8px,env(safe-area-inset-bottom))}
.bk .bk-pages{border-radius:22px}
.bk .bk-grid{gap:7px}
.bk .bk-recipe{padding:9px 6px 8px;gap:5px}
.bk .bk-cards[data-tucked]{bottom:calc(var(--pad-clearance,162px) + 114px)}
.bk .bk-cards[data-tucked] .bk-pages{max-height:23vh}
}
@media(max-height:480px){
.bk .bk-recipes{width:44px;padding:0!important;justify-content:center}.bk .bk-recipes>:is(span,kbd){display:none}
.bk .bk-cards[data-modal]{padding:6px 8px}
.bk .bk-pages{gap:5px;border-radius:19px}
.bk .bk-title p{display:none}
.bk .bk-grid{grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
.bk .bk-recipe{gap:4px;padding:6px 4px;border-radius:13px}
.bk .bk-recipe strong{min-height:0;font-size:11.5px}
.bk .bk-recipe>canvas{width:32px!important;height:32px!important;padding:4px}
.bk .bk-steps{gap:2px}.bk .bk-steps span{height:23px;padding:0 2px}
.bk .bk-tag{min-height:19px;padding:0 6px;font-size:10.5px}
.bk .bk-cards[data-tucked]{right:50%;transform:translateX(50%);bottom:66px}
.bk .bk-cards[data-tucked] .bk-pages{max-height:54vh}
}`;

export function createBook({ stage, root, strip, before, el, tap, pic, state, online, live, signal }) {
  const none = { draw() {}, sense() {}, close() {} };
  if (!live) return none;
  const open = tap(el("button", "bk-recipes"), () => toggle());
  strip.insertBefore(open, before);
  pic(open, "golden", 24);
  el("span", "", open, "Recipes");
  const badge = el("kbd", "", open, "R");
  open.setAttribute("aria-label", "Recipe book");
  open.setAttribute("aria-expanded", "false");
  open.setAttribute("aria-keyshortcuts", "R");

  const layer = el("section", "bk-cards", root),
    pages = el("div", "bk-pages", layer),
    title = el("header", "bk-title", pages),
    heading = el("div", "", title);
  el("h2", "", heading, "Recipe book");
  const count = el("p", "", heading),
    shut = tap(el("button", "bk-shut", title), () => close()),
    grid = el("ul", "bk-grid", pages);
  layer.hidden = true;
  layer.setAttribute("aria-label", "Recipe book");
  // A short screen scrolls the cards, so the keyboard can reach them too.
  grid.tabIndex = 0;
  grid.setAttribute("role", "list");
  grid.setAttribute("aria-label", "Recipes");
  layer.addEventListener("click", (e) => e.target === layer && close(), { signal });

  let shown = "",
    // "" while shut, "modal" with the shift paused, "tucked" beside it.
    way = "",
    pressed = false,
    muted = [];
  function fill() {
    const next = [state.camp?.rev, state.camp?.day, state.camp?.recipes.length, state.mode, state.level].join();
    if (next === shown) return;
    shown = next;
    const cards = recipeCards(state),
      known = cards.filter((c) => c.status === "known").length;
    count.textContent = state.camp
      ? known + " of " + cards.length + " unlocked · Pays before tips and bonuses"
      : stages[state.level].name + " · " + known + " on the menu · Pays before time tips";
    grid.replaceChildren();
    for (const card of cards) {
      const item = el("li", "bk-recipe", grid);
      item.dataset.status = card.status;
      if (card.status === "known") el("span", "bk-flag", item, "✓");
      pic(item, plated(card.id), 46);
      el("strong", "", item, card.name);
      const row = el("div", "bk-steps", item);
      for (const { part, raw, tools } of card.steps) {
        const chip = el("span", "", row);
        if (tended.includes(part)) chip.dataset.garden = "";
        chip.title = [raw, ...tools].map((k) => label(k)).join(" › ");
        pic(chip, raw, 22);
        for (const tool of tools) {
          el("i", "", chip, "›");
          pic(chip, tool, 18);
        }
      }
      const pay = el("div", "bk-pay", item);
      if (state.camp) pic(pay, "coin", 16);
      pay.append(state.camp ? String(card.pay) : card.pay + " pts");
      // The badge and the way to unlock share one line under the price.
      if (card.fresh) {
        const tag = el("div", "bk-tag", item);
        tag.dataset.kind = "fresh";
        pic(tag, "shiso", 15);
        tag.append("+50% Garden Fresh");
      }
      if (card.how) el("div", "bk-tag", item, (card.status === "next" ? "Next · " : "") + card.how).dataset.kind = card.status;
      // The pictures say it to the eye, one sentence says it to a screen reader.
      for (const node of item.children) node.setAttribute("aria-hidden", "true");
      el("span", "bk-said", item, describe(card));
    }
  }
  const playing = () => stage.dataset.mode === "play" && !state.finished;
  /** Online only the shift itself has room for it. */
  const allowed = () => playing() && (online ? state.phase === undefined || state.phase === "play" : state.phase !== "link");
  function toggle() {
    if (way) close();
    else if (allowed()) show();
  }
  function show() {
    fill();
    // The arcade answers this click at once by leaving play mode.
    if (!online) stage.querySelector("#pause")?.click();
    pressed = !online && stage.dataset.mode === "paused";
    way = pressed ? "modal" : "tucked";
    layer.toggleAttribute("data-modal", pressed);
    layer.toggleAttribute("data-tucked", !pressed);
    layer.setAttribute("role", pressed ? "dialog" : "region");
    if (pressed) layer.setAttribute("aria-modal", "true");
    else layer.removeAttribute("aria-modal");
    shut.textContent = pressed ? "Back to cooking" : "Close";
    layer.hidden = false;
    grid.scrollTop = 0;
    open.setAttribute("aria-expanded", "true");
    if (!pressed) return;
    // Nothing behind the page may take the focus until it closes.
    muted = [...stage.children].filter((node) => node !== root && node.tagName !== "CANVAS" && !node.inert);
    for (const node of muted) node.inert = true;
    shut.focus({ preventScroll: true });
  }
  function hide() {
    if (!way) return;
    way = "";
    for (const node of muted) node.inert = false;
    muted = [];
    layer.hidden = true;
    open.setAttribute("aria-expanded", "false");
    if (layer.contains(document.activeElement)) document.activeElement.blur();
  }
  function close() {
    const resume = way === "modal" && pressed && stage.dataset.mode === "paused";
    hide();
    if (resume) stage.querySelector("#resume")?.click();
  }
  // Resuming any other way, or leaving the shift, shuts the book too.
  const watcher = new MutationObserver(() => {
    if (way && stage.dataset.mode !== (way === "modal" ? "paused" : "play")) hide();
  });
  watcher.observe(stage, { attributes: true, attributeFilter: ["data-mode"] });
  signal.addEventListener("abort", () => (watcher.disconnect(), hide()), { once: true });
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.code === "KeyR" && !e.repeat && !e.target.closest?.("input,textarea,select,[contenteditable]") && !document.querySelector("dialog[open]")) {
      if (!way && !allowed()) return;
      e.preventDefault();
      toggle();
    } else if (e.code === "Escape" && way === "tucked") {
      // Beside a running shift, Escape shuts the book and leaves Pause alone.
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    } else if (e.code === "Tab" && way === "modal") {
      e.preventDefault();
      (document.activeElement === shut ? grid : shut).focus({ preventScroll: true });
    }
  }, { signal, capture: true });
  // The shell may consume direction edges for focus while paused. Held
  // directions still reach us, including a quick tap on either controller.
  let direction = 0, repeat = 0, releasing = false;
  watchPads((e) => {
    if (!(e.held & (PAD.B | PAD.Y))) releasing = false;
    if (!way && (!(e.edges & (PAD.SELECT | PAD.Y)) || !allowed())) return;
    if (document.querySelector("dialog[open]")) return;
    if (e.take(PAD.SELECT | PAD.Y) || (way && e.take(PAD.B))) {
      direction = 0;
      releasing = way === "tucked";
      toggle();
      return;
    }
    if (!way) return;
    const step = recipeScroll(e.held);
    if (step && (step !== direction || e.now >= repeat)) {
      grid.scrollTop += step * Math.max(48, grid.clientHeight * .72);
      repeat = e.now + (step === direction ? 140 : 360);
    }
    direction = step;
  }, { signal });
  return {
    /** Shut the tucked page when the shift gives way to a card or the panel. */
    draw() {
      if (way === "tucked" && !allowed()) hide();
    },
    /** Name the button for the device in hand. */
    sense(device, family) {
      const words = device === "touch" ? "" : family ? padBadge("select", family) : "R";
      if (badge.textContent === words && badge.hidden === !words) return;
      badge.textContent = words;
      badge.hidden = !words;
      badge.className = family ? "pad" : "";
    },
    get reading() { return !!way || releasing; },
    close,
  };
}

export function recipeScroll(held) {
  return Number(!!(held & (PAD.DOWN | PAD.RIGHT))) - Number(!!(held & (PAD.UP | PAD.LEFT)));
}
