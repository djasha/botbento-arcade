// Which picture this machine gets. 0 is the light one, 1 the standard one and
// 2 is Ultra, for strong graphics cards and the desktop app.
import { getSettings, onSettingsChange, updateSettings } from "../../settings.js";
import { softwareRenderer } from "../../display.js";

const KEY = "crumbcircuit.picture.v1";
function saved(value) {
  try {
    if (value === undefined) return localStorage.getItem(KEY);
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {}
}

// A card that had to give up every Ultra saving starts the next race on the
// standard picture. It may try again when the app is opened anew.
const TIRED = "crumbcircuit.tired.v1";
export function tire() {
  if (getSettings().quality !== "auto") return;
  try {
    sessionStorage.setItem(TIRED, "1");
  } catch {}
}
function tired() {
  try {
    return sessionStorage.getItem(TIRED) === "1";
  } catch {
    return false;
  }
}

export function pictureTier(quality, renderer, place = globalThis.location?.protocol) {
  if (quality === "ultra") return 2;
  if (quality !== "high") return 0;
  const choice = getSettings().quality;
  if (choice === "high") return saved() === "ultra" ? 2 : 1;
  // The desktop app owns its window, so Auto begins at the top there and eases
  // off if the frame rate asks for it. A browser keeps the standard picture.
  const real = renderer?.isWebGLRenderer && !softwareRenderer(renderer);
  return choice === "auto" && place === "botbento-pages:" && real && !tired() ? 2 : 1;
}

// Ultra joins the graphics choices of the shared settings sheet, for this game only.
export function ultraChoice(root) {
  const row = root.querySelector('[data-option="quality"]')?.parentElement;
  if (!row || row.querySelector("[data-ultra]")) return;
  const plain = [...row.querySelectorAll('[data-option="quality"]')],
    high = plain.find((b) => b.value === "high"),
    ultra = document.createElement("button");
  ultra.type = "button";
  ultra.dataset.ultra = "";
  ultra.textContent = "Ultra";
  high.after(ultra);
  row.style.gridTemplateColumns = "1fr 1fr 1fr 1.6fr";
  const paint = () => {
    const on = getSettings().quality === "high" && saved() === "ultra";
    ultra.setAttribute("aria-pressed", String(on));
    high.setAttribute("aria-pressed", String(getSettings().quality === "high" && !on));
  };
  ultra.onclick = () => {
    saved("ultra");
    updateSettings({ quality: "high" });
    paint();
  };
  for (const button of plain)
    button.addEventListener("click", () => {
      saved("");
      paint();
    });
  // The sheet repaints its own buttons after every change, so follow it.
  const stop = onSettingsChange(() => (row.isConnected ? paint() : stop()));
  paint();
}

// Turn the stage's resolution steps into a few more savings, one after another,
// none of which needs a new shader program.
export const comfort = (scale) => (scale > 0.94 ? 0 : scale > 0.84 ? 1 : scale > 0.72 ? 2 : 3);
