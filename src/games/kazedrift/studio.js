import { fields, labels, nameOf, preset, wardrobe } from "./look.js";

// The wardrobe. It opens from the start menu and from Pause, lives inside the
// shell's overlay, and changes the skater standing on the road behind it.
const styles = `
.stage[data-kz-studio] #overlay{background:none!important;backdrop-filter:none!important;padding:0;z-index:6}
.stage[data-kz-studio] #overlay>:not(.kz-studio),.stage[data-kz-studio] .hudtop{display:none!important}
.kz-open{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:7px 15px 7px 10px;border-radius:22px;font-weight:720;font-size:14px;color:#131a36;background:#fff;border:0;cursor:pointer;box-shadow:0 3px 0 #ff7a59,0 6px 18px #0b102745}
.kz-open:hover{background:#fff3ea}.kz-open svg{width:20px;height:20px}
.duel-pick-row .kz-open{min-height:36px;padding:5px 13px 5px 8px;margin-left:4px;text-shadow:none}
@media(max-width:720px){.duel-pick-row .kz-open{grid-column:1/-1;justify-content:center;margin:0;white-space:nowrap}}
@media(max-height:520px) and (orientation:landscape){.launch .duel-pick-row:has(.kz-open){grid-template-columns:40px repeat(4,minmax(0,1fr)) 46px}.launch .duel-pick-row:has(.kz-open) .duel-pick-label{grid-row:1}.duel-pick-row .kz-open{grid-column:auto;justify-content:center;margin:0;padding:0;font-size:0;gap:0}}
.kz-studio{position:absolute;inset:0;display:flex;justify-content:flex-end;align-items:center;padding:var(--top) var(--right) var(--bottom) var(--left);color:#fff;touch-action:none;cursor:grab;font-family:"Avenir Next","Nunito Sans",Nunito,"Segoe UI",system-ui,sans-serif}
.kz-studio:active{cursor:grabbing}
.kz-card{width:min(440px,100%);max-height:100%;display:flex;flex-direction:column;border-radius:26px;background:#131a36e0;border:1px solid #ffffff2e;box-shadow:0 20px 60px #0b102780;cursor:default;touch-action:auto;overflow:hidden}
.kz-card header{display:flex;align-items:center;gap:10px;padding:17px 18px 11px 22px}
.kz-card h2{margin:0;font-size:25px;font-weight:900;font-style:italic;letter-spacing:-.02em;flex:1;line-height:1.1}
.kz-card h2 small{display:block;font:650 12px/1.3 inherit;font-size:12px;font-style:normal;letter-spacing:0;color:#b8c3e6;margin-top:2px}
.kz-card button{font:inherit;color:inherit;border:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-align:center;padding:0}
.kz-close{width:44px;height:44px;border-radius:50%;background:#ffffff1f;font-size:20px;line-height:1}
.kz-seats{display:flex;gap:4px;background:#ffffff17;border-radius:18px;padding:3px}
.kz-seats button{padding:7px 13px;border-radius:15px;background:none;font-weight:750;font-size:13px;min-height:38px}.kz-seats [aria-pressed=true]{background:#fff;color:#131a36}
.kz-rows{overflow-y:auto;padding:2px 22px 8px;display:grid;gap:13px;overscroll-behavior:contain;touch-action:pan-y}
.kz-rows fieldset{border:0;margin:0;padding:0;min-width:0}
.kz-rows legend{display:flex;justify-content:space-between;width:100%;padding:0 0 7px;font-size:12px;font-weight:760;letter-spacing:.06em;text-transform:uppercase;color:#b8c3e6}
.kz-rows legend b{letter-spacing:0;text-transform:none;color:#fff;font-size:13px}
.kz-set{display:flex;flex-wrap:wrap;gap:6px}
.kz-set button{transition:none;position:relative;min-height:44px;min-width:44px;border-radius:14px;background:#ffffff1a;outline-offset:2px}
.kz-set .kz-word{padding:0 14px;font-weight:720;font-size:14px}
.kz-set .kz-word[aria-checked=true]{background:#fff;color:#131a36}
.kz-set .kz-dot{width:44px;border-radius:50%;background:var(--c);border:3px solid #ffffff38}
.kz-set .kz-strip{width:64px;background:linear-gradient(115deg,var(--a) 0 42%,var(--b) 42% 58%,var(--d) 58%);border:3px solid #ffffff38;border-radius:22px}
.kz-set :is(.kz-dot,.kz-strip)[aria-checked=true]{border-color:#fff;box-shadow:0 0 0 3px #ff7a59}
.kz-set .kz-wheel{width:44px;border-radius:50%;background:radial-gradient(circle,#fff 0 20%,#131a36 21% 27%,var(--c) 28%);border:3px solid #ffffff38}
.kz-set .kz-wheel[aria-checked=true]{border-color:#fff;box-shadow:0 0 0 3px #ff7a59}
.kz-card button:focus-visible{outline:3px solid #7be8ff}
.kz-card footer{display:flex;gap:8px;padding:13px 18px 17px 22px;align-items:center}
.kz-card footer button{min-height:46px;border-radius:23px;padding:0 17px;font-weight:760;font-size:14px;background:#ffffff1f}
.kz-card footer .kz-done{background:#ff7a59;color:#1c1022;flex:1;font-size:16px}
.kz-tip{position:absolute;left:var(--left);bottom:var(--bottom);font-size:13px;font-weight:650;background:#131a36b0;padding:7px 13px;border-radius:18px;pointer-events:none}
@media(max-width:760px),(max-aspect-ratio:1){
  .kz-studio{align-items:flex-end;justify-content:center;padding:0}
  .kz-card{width:100%;max-height:56%;border-radius:26px 26px 0 0;padding-bottom:env(safe-area-inset-bottom)}
  .kz-card header{padding:12px 14px 7px 18px}.kz-card h2{font-size:21px}.kz-rows{padding:2px 18px 6px;gap:10px}.kz-card footer{padding:9px 14px 13px 18px}.kz-tip{bottom:auto;top:calc(env(safe-area-inset-top) + 14px);left:50%;transform:translateX(-50%)}
}
@media(max-height:520px) and (orientation:landscape){.kz-studio{justify-content:flex-end;align-items:stretch;padding:0}.kz-card{width:min(430px,56%);max-height:100%;border-radius:22px 0 0 22px}}
`;
const hanger = '<svg viewBox="0 0 24 24" fill="none" stroke="#ff5f3d" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9.2c0-2.1 2.3-1.8 2.3-3.6A2.3 2.3 0 0 0 9.8 5M12 9.2 3.2 15.6c-1 .8-.6 2.4.8 2.4h16c1.4 0 1.8-1.6.8-2.4Z"/></svg>';

/**
 * `seats` lists the local players as {slot, character}. `onLook(slot, look)` dresses
 * the model and `onOpen(slot | null)` moves the camera.
 */
export function createStudio({ canvas, closet, seats, onLook, onOpen, spin }) {
  const stage = canvas?.closest?.(".stage"), overlay = stage?.querySelector("#overlay");
  if (!overlay) return null;
  const style = document.createElement("style");
  style.textContent = styles;
  stage.append(style);
  let panel = null, seat = seats[0], from = null, moved = false;

  function close() {
    if (!panel) return;
    panel.remove();
    panel = null;
    delete stage.dataset.kzStudio;
    window.removeEventListener("keydown", keys, true);
    onOpen(null);
    from?.isConnected && from.focus({ preventScroll: true });
  }
  function keys(event) {
    // The shell starts and resumes races with Enter, Space, Escape and P.
    event.stopImmediatePropagation();
    if (event.code === "Escape") { event.preventDefault(); close(); return; }
    const button = event.target.closest?.("[role=radio]"), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.code];
    if (button && step) {
      event.preventDefault();
      const all = [...button.parentNode.children], next = all[(all.indexOf(button) + step + all.length) % all.length];
      next.focus(); next.click();
    } else if (event.code === "Tab") {
      const all = [...panel.querySelectorAll("button")].filter(b => b.tabIndex >= 0), at = all.indexOf(document.activeElement);
      event.preventDefault();
      all[(at + (event.shiftKey ? -1 : 1) + all.length) % all.length].focus();
    } else if (!event.target.closest?.("button") && ["Space", "Enter"].includes(event.code)) event.preventDefault();
  }
  function paint() {
    const look = closet.read(seat.character);
    panel.querySelector("h2").firstChild.textContent = nameOf(seat.character) + "’s setup";
    for (const field of fields) {
      const box = panel.querySelector(`[data-field=${field}]`), row = wardrobe[field];
      box.querySelector("legend b").textContent = row.find(o => o.id === look[field]).name;
      for (const b of box.querySelectorAll("[role=radio]")) { const on = b.dataset.pick === look[field]; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; }
    }
    for (const b of panel.querySelectorAll("[data-seat-pick]")) b.setAttribute("aria-pressed", String(Number(b.dataset.seatPick) === seat.slot));
    return look;
  }
  const wear = patch => { onLook(seat.slot, closet.write(seat.character, patch)); paint(); };
  function open() {
    if (panel) return;
    from = document.activeElement;
    panel = document.createElement("div");
    panel.className = "kz-studio";
    const button = (field, o) => {
      const kind = field === "hair" ? "word" : field === "deck" ? "strip" : field === "wheels" ? "wheel" : "dot";
      const paintBox = kind === "strip" ? `--a:${o.colors[0]};--b:${o.colors[1]};--d:${o.colors[2]}` : `--c:${o.color}`;
      return `<button type="button" role="radio" class="kz-${kind}" data-pick="${o.id}" aria-label="${o.name}" title="${o.name}"${kind === "word" ? "" : ` style="${paintBox}"`}>${kind === "word" ? o.name : ""}</button>`;
    };
    panel.innerHTML = `<div class="kz-card" role="dialog" aria-modal="true" aria-label="Customize skater">
      <header><h2><span></span><small>Saved on this device and shown to the people you race</small></h2>
        ${seats.length > 1 ? `<div class="kz-seats">${seats.map(s => `<button type="button" data-seat-pick="${s.slot}">P${s.slot + 1}</button>`).join("")}</div>` : ""}
        <button type="button" class="kz-close" aria-label="Close">✕</button></header>
      <div class="kz-rows">${fields.map(f => `<fieldset data-field="${f}"><legend>${labels[f]}<b></b></legend><div class="kz-set" role="radiogroup" aria-label="${labels[f]}">${wardrobe[f].map(o => button(f, o)).join("")}</div></fieldset>`).join("")}</div>
      <footer><button type="button" data-do="shuffle">Surprise me</button><button type="button" data-do="reset">Reset</button><button type="button" class="kz-done">Done</button></footer></div><div class="kz-tip">Drag to turn</div>`;
    panel.addEventListener("click", event => {
      const b = event.target.closest("button");
      if (!b) return;
      if (b.dataset.pick) wear({ [b.closest("[data-field]").dataset.field]: b.dataset.pick });
      else if (b.dataset.seatPick) { seat = seats.find(s => s.slot === Number(b.dataset.seatPick)); paint(); onOpen(seat.slot); }
      else if (b.dataset.do === "shuffle") wear(Object.fromEntries(fields.map(f => [f, wardrobe[f][Math.floor(Math.random() * wardrobe[f].length)].id])));
      else if (b.dataset.do === "reset") { onLook(seat.slot, closet.reset(seat.character)); paint(); }
      else close();
    });
    let held = null, x = 0;
    panel.addEventListener("pointerdown", event => { if (event.target === panel) { held = event.pointerId; x = event.clientX; panel.setPointerCapture(held); moved = true; panel.querySelector(".kz-tip").style.opacity = 0; } });
    panel.addEventListener("pointermove", event => { if (event.pointerId === held) { spin((event.clientX - x) * 0.011); x = event.clientX; } });
    for (const n of ["pointerup", "pointercancel"]) panel.addEventListener(n, () => { held = null; });
    overlay.append(panel);
    stage.dataset.kzStudio = "";
    window.addEventListener("keydown", keys, true);
    onLook(seat.slot, paint());
    onOpen(seat.slot);
    panel.querySelector("[aria-checked=true]")?.focus({ preventScroll: true });
  }
  const trigger = label => { const b = document.createElement("button"); b.type = "button"; b.className = "kz-open"; b.innerHTML = hanger + label; b.setAttribute("aria-label", "Customize skater"); b.onclick = open; return b; };
  function decorate() {
    // The shell replaced the menu while the wardrobe was open.
    if (panel && !panel.isConnected) { panel = null; delete stage.dataset.kzStudio; window.removeEventListener("keydown", keys, true); onOpen(null); }
    const row = overlay.querySelector('.launch [data-field="character"]'), paused = overlay.querySelector("#resume")?.closest(".actions"), ended = overlay.querySelector("#modes")?.closest(".actions");
    if (row && !row.querySelector(".kz-open")) row.append(trigger("Customize"));
    if (paused && !paused.querySelector(".kz-open")) paused.append(trigger("Customize"));
    void ended;
  }
  const observer = new MutationObserver(decorate);
  observer.observe(overlay, { childList: true });
  decorate();
  return {
    get open() { return !!panel; }, show: open, close, turned: () => moved,
    dispose() { observer.disconnect(); close(); overlay.querySelectorAll(".kz-open").forEach(b => b.remove()); style.remove(); },
  };
}
export { preset };
