// The Lookbook: a small badge on the ready and results screens that opens the stylist's
// collection. It is an ordinary button and a native modal dialog, so mouse, touch, Tab,
// Escape and the Arcade's controller menu all work without anything special here.
import { PAD, watchPads } from "../../gamepad.js";
import { icon } from "./hud.js";
import { SIGNATURES } from "./wardrobe.js";

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500l2.900 6.200 6.800.8-5 4.600 1.300 6.700L12 17.500l-6 3.300 1.300-6.700-5-4.600 6.800-.8z"/></svg>';
const RING = '<svg viewBox="0 0 24 24"><path d="M12 5a7 7 0 100 14 7 7 0 000-14zm0 2a5 5 0 110 10 5 5 0 010-10zM11.300 0h1.400l-.3 3.600h-.8zM11.300 24h1.400l-.3-3.600h-.8zM0 11.300v1.400l3.600-.3v-.8zM24 11.300v1.400l-3.600-.3v-.8zM3 4l1-1 2.700 2.500-1.200 1.200zM21 20l-1 1-2.700-2.500 1.200-1.200zM20 3l1 1-2.500 2.700-1.200-1.200zM4 21l-1-1 2.500-2.700 1.200 1.200z"/></svg>';
const ART = { sheen: icon("gown"), tiara: icon("tiara"), cape: icon("cape"), halo: RING };
const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const five = n => `<span class="five" role="img" aria-label="${n ? `Best show ${n} of 5 stars` : "No show yet"}">${[1, 2, 3, 4, 5].map(i => `<i${i <= n ? ' class="y"' : ""}>${STAR}</i>`).join("")}</span>`;

const CSS = `.slb-badge{display:none;position:absolute;z-index:5;top:calc(var(--top,12px) + 58px);right:var(--right,14px);min-height:46px;padding:6px 15px 6px 8px;gap:10px;align-items:center;border-radius:24px;border:1px solid #f3c97799;background:#1a1022e6;color:#fff3d8;font:600 15px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:left;cursor:pointer;box-shadow:0 6px 20px #0006;touch-action:manipulation}
.stage:is([data-mode=ready],[data-mode=ended])>.slb-badge{display:flex}.slb-badge:hover{background:#2c1838;border-color:#ffe7b0}.slb-badge:focus-visible,.slb :focus-visible{outline:3px solid #ffe7b0;outline-offset:3px}
.slb-badge>i{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:#f3c977;color:#2b1430;font-size:18px}.slb-badge b,.slb-badge small{display:block}.slb-badge b{font:600 16px/1.1 Georgia,"Times New Roman",serif}.slb-badge small{margin-top:2px;color:#f6d9a4;font-size:12px;font-variant-numeric:tabular-nums}
.slb-badge.new{border-color:#ffe7b0;box-shadow:0 0 0 3px #f3c97740,0 6px 24px #0008}
.slb-badge svg,.slb svg{width:1em;height:1em;fill:currentColor;display:block}
.slb{width:min(700px,calc(100vw - 24px));max-width:none;max-height:min(720px,calc(100dvh - 24px));margin:auto;padding:0;border:1px solid #f3c97766;border-radius:20px;background:#1a1022;color:#fff8f0;font:500 15px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;box-shadow:0 24px 80px #000a}
.slb::backdrop{background:#0b0612b8}.slb *{box-sizing:border-box}
.game dialog.slb,dialog.slb{scroll-padding:100px 0 12px}
.slb header{position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 16px 12px 24px;background:#1a1022}
.slb h2{margin:0;font:600 30px/1.1 Georgia,"Times New Roman",serif;color:#ffe7b0}.slb h3{margin:20px 0 10px;font:600 18px/1.2 Georgia,"Times New Roman",serif;color:#ffe7b0}
.slb .total{margin:3px 0 0;color:#e6d3e2;font-variant-numeric:tabular-nums}
.slb button{display:grid;place-items:center;font:inherit;text-align:center;color:inherit;cursor:pointer;touch-action:manipulation}.slb .shut{width:44px;height:44px;flex:none;border:0;border-radius:50%;background:#ffffff17;font-size:18px}.slb .shut:hover{background:#ffffff2e}
.slb main{padding:0 24px 24px}.slb main>h3:first-child{margin-top:4px}
.slb ul{list-style:none;margin:0;padding:0}.slb .venues{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.slb .venues li{padding:12px 14px;border-radius:12px;background:#ffffff0f}.slb .venues .here{background:#f3c97724}.slb .venues b{display:block;margin-bottom:7px;font-weight:600}
.slb .five{display:flex;gap:3px;font-size:20px}.slb .five i{color:#ffffff2e}.slb .five .y{color:#ffd45e}
.slb .items li{display:grid;grid-template-columns:48px 1fr auto;gap:4px 14px;align-items:center;padding:12px 0;border-top:1px solid #ffffff1c}.slb .items li:first-child{border-top:0;padding-top:4px}
.slb .art{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;font-size:27px;background:#ffffff12;color:#ffffff66}.slb .got .art{background:linear-gradient(140deg,#ffe7b0,#eaa27f);color:#33163a}
.slb .items b{display:block;font-weight:650}.slb .items p{margin:2px 0 0;font-size:14px;color:#dccbd9}
.slb .need{min-width:104px;text-align:right;font-size:14px;color:#f6d9a4;font-variant-numeric:tabular-nums}.slb .need u{display:block;height:5px;margin-top:6px;border-radius:4px;background:linear-gradient(90deg,#f3c977 var(--p),#ffffff24 0)}
.slb [role=switch]{min-width:104px;min-height:44px;padding:8px 16px;border-radius:22px;border:1px solid #f3c977;background:none;font-weight:650;color:#ffe7b0}.slb [role=switch][aria-checked=true]{background:#f3c977;color:#2b1430}
.slb .fresh b:after{content:"New";display:inline-block;margin-left:8px;padding:1px 8px;border-radius:10px;background:#ffe7b0;color:#33163a;font-size:12px;vertical-align:1px}
.slb .note{margin:14px 0 0;font-size:14px;color:#f6d9a4}
@media (max-width:560px){.slb header{padding:14px 12px 10px 18px}.slb main{padding:0 18px 20px}.slb .venues{grid-template-columns:1fr;gap:6px}.slb .venues li{display:flex;justify-content:space-between;align-items:center;padding:10px 14px}.slb .venues b{margin:0}.slb .items li{grid-template-columns:40px 1fr auto;gap:4px 10px}.slb .art{width:40px;height:40px;font-size:23px}.slb .need,.slb [role=switch]{min-width:82px}}
@media (max-height:520px){.slb-badge{top:calc(var(--top,9px) + 52px);min-height:44px}}
/* A short phone has no room under the toolbar, so the badge becomes a star beside the seats. */
@media (max-width:560px) and (min-height:521px) and (max-height:760px){.slb-badge{top:auto;bottom:var(--bottom,14px);width:46px;padding:6px}.slb-badge span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}`;

/**
 * `change` runs after a signature is put on or taken off, so the models can follow.
 * `update(award)` repaints after a show; `award` is what collection.record() returned.
 */
export function createLookbook(host, { collection, venue, stages, change = () => {} }) {
  const doc = host.ownerDocument, badge = doc.createElement("button"), dialog = doc.createElement("dialog"), style = doc.createElement("style");
  let fresh = [], gained = 0;
  style.textContent = CSS;
  badge.type = "button"; badge.className = "slb-badge"; badge.setAttribute("aria-haspopup", "dialog");
  dialog.className = "slb"; dialog.setAttribute("aria-label", "Lookbook");
  host.append(style, badge, dialog);

  function paintBadge() {
    const { stars } = collection.data, open = SIGNATURES.filter(s => collection.unlocked(s.id)).length;
    const next = fresh.length ? `Unlocked: ${SIGNATURES.find(s => s.id === fresh.at(-1)).name}` : gained ? `+${plural(gained, "star")}, ${stars.toLocaleString("en-US")} in all` : `${plural(stars, "star")} · ${open} of ${SIGNATURES.length} signatures`;
    badge.classList.toggle("new", fresh.length > 0);
    badge.innerHTML = `<i>${STAR}</i><span><b>Lookbook</b><small>${next}</small></span>`;
  }
  function paint() {
    const { shows, stars, best } = collection.data;
    dialog.innerHTML = `<header><div><h2>Lookbook</h2><p class="total">${plural(stars, "star")} from ${plural(shows, "show")}</p></div><button type="button" class="shut" aria-label="Close Lookbook">✕</button></header><main>
      <h3>Best show at each venue</h3><ul class="venues">${stages.map(s => `<li${s.id === venue ? ' class="here"' : ""}><b>${s.name}</b>${five(best[s.id])}</li>`).join("")}</ul>
      <h3>Signature pieces</h3><ul class="items">${SIGNATURES.map(s => {
        const got = collection.unlocked(s.id), on = collection.worn() & 1 << SIGNATURES.indexOf(s);
        return `<li class="${got ? "got" : ""}${fresh.includes(s.id) ? " fresh" : ""}"><span class="art" aria-hidden="true">${ART[s.id]}</span><div><b>${s.name}</b><p>${s.line}</p></div>${got
          ? `<button type="button" role="switch" data-id="${s.id}" aria-checked="${!!on}" aria-label="Wear ${s.name}">${on ? "Wearing" : "Wear"}</button>`
          : `<div class="need" tabindex="0">${stars} of ${s.stars} stars<u style="--p:${stars / s.stars * 100}%"></u></div>`}</li>`;
      }).join("")}</ul>${collection.saved ? "" : '<p class="note">This browser is not saving your collection. It lasts until you leave this page.</p>'}</main>`;
  }
  badge.onclick = () => { paint(); dialog.showModal(); dialog.scrollTop = 0; };
  // A and B, focus and repeat belong to the shell's native dialog menu.
  // Y gives either controller a direct path from the launch/results screen.
  const stop = watchPads(e => {
    if (!["ready", "ended"].includes(host.dataset.mode) || doc.querySelector("dialog[open]:not(.slb)")) return;
    if (e.take(PAD.Y)) dialog.open ? dialog.close() : badge.click();
  });
  dialog.onclick = (e) => {
    if (e.target === dialog || e.target.closest(".shut")) return dialog.close();
    const id = e.target.closest("[data-id]")?.dataset.id;
    if (!id) return;
    const on = collection.toggle(id);
    const button = e.target.closest("[data-id]");
    button.setAttribute("aria-checked", String(on));
    button.textContent = on ? "Wearing" : "Wear";
    change();
  };
  // The Arcade starts a run on Space or Enter and pauses on Escape. Keys pressed here stay here.
  dialog.onkeydown = badge.onkeydown = (e) => { if (e.currentTarget === dialog || ["Enter", "Space"].includes(e.code)) e.stopPropagation(); };
  dialog.onclose = () => { fresh = []; paintBadge(); };
  // A run can begin from a controller or an online room while the Lookbook is open.
  const watch = new MutationObserver(() => {
    if (host.dataset.mode === "play") { fresh = []; gained = 0; paintBadge(); }
    if (dialog.open && !["ready", "ended"].includes(host.dataset.mode)) dialog.close();
  });
  watch.observe(host, { attributes: true, attributeFilter: ["data-mode"] });
  paintBadge();
  return {
    update(award) { fresh = award.unlocked; gained = award.stars; paintBadge(); if (dialog.open) paint(); },
    dispose() { stop(); watch.disconnect(); if (dialog.open) dialog.close(); badge.remove(); dialog.remove(); style.remove(); },
  };
}
