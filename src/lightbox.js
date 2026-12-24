// Full-size pictures. Swipe, use the arrow keys or press the edges.
import { icon, reduced } from "./ui.js";
import { esc } from "./releases.js";

export function lightbox(pictures, start = 0) {
  const box = document.createElement("dialog"), turn = pictures.length > 1;
  box.className = "lightbox";
  box.setAttribute("aria-label", "Pictures");
  const button = (cls, name, label) => `<button type="button" class="round ${cls}" aria-label="${label}" title="${label}">${icon(name)}</button>`;
  box.innerHTML = `<div class="strip" tabindex="0" role="group" aria-label="Pictures, side by side">${pictures.map((p, i) => `<figure><img alt="${esc(p.alt)}" loading="lazy" width="1600" height="900" src="${esc(p.large)}"><figcaption>${esc(p.alt)}${turn ? `<small>${i + 1} of ${pictures.length}</small>` : ""}</figcaption></figure>`).join("")}</div>
    ${button("shut", "close", "Close")}${turn ? button("turn left", "back", "Previous picture") + button("turn right", "next", "Next picture") : ""}`;
  document.body.append(box);
  box.showModal();
  const strip = box.firstElementChild;
  let at = start;
  const go = (n, smooth = true) => { at = (n + pictures.length) % pictures.length; strip.scrollTo({ left: strip.clientWidth * at, behavior: smooth && !reduced ? "smooth" : "auto" }); };
  go(start, false);
  box.querySelector(turn ? ".right" : ".shut").focus({ preventScroll: true });
  strip.addEventListener("scrollend", () => { at = Math.round(strip.scrollLeft / strip.clientWidth); });
  box.querySelector(".shut").onclick = () => box.close();
  if (turn) { box.querySelector(".left").onclick = () => go(at - 1); box.querySelector(".right").onclick = () => go(at + 1); }
  box.onkeydown = e => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); go(at + (e.key === "ArrowRight" ? 1 : -1)); } };
  box.onclick = e => { if (e.target === box || e.target.matches("figure,.strip")) box.close(); };
  box.onclose = () => box.remove();
}
