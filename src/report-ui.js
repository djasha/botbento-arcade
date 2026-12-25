import { icon } from "./icons.js";
import { esc } from "./releases.js";

const categories = ["Bug", "Graphics", "Controls", "Performance", "Audio", "Gameplay", "Idea"];
const tags = {
  "visual-glitch": "Visual glitch", "controls-stuck": "Controls stuck", "low-fps": "Low FPS",
  "audio-issue": "Audio issue", "crash-freeze": "Crash / freeze", "balance-fun": "Balance / fun",
};

// Only keep a single line of the message. Never serialize a rejection object,
// a stack, the script URL, or the rest of a line containing credentials.
function summary(value) {
  if (typeof value !== "string") return "";
  return value.slice(0, 1024).split(/[?#\r\n%]|\b(?:bearer|basic|authorization|cookie|password|secret|party|room|race|(?:access|refresh|id|auth)?[-_ ]?token|api[-_ ]?key)\b/i, 1)[0]
    .replace(/\S*@\S*|(?:https?|file|blob|wss?):\/\/\S*|\beyJ[\w-]+\.[\w.-]+|[\w-]{20,}(?:\.[\w-]+)*/gi, "[removed]")
    .replace(/\s+/g, " ").trim().slice(0, 180);
}

const buffers = new WeakMap();
export function installErrorBuffer(win) {
  if (buffers.has(win)) return buffers.get(win);
  const lines = [], read = () => lines.slice();
  const capture = event => {
    try {
      const reason = event.type === "error" ? event.message : event.reason;
      const line = summary(typeof reason === "string" ? reason : reason?.message);
      if (!line) return;
      if (lines.length === 8) lines.shift();
      lines.push(line);
    } catch { /* A rejection can even throw when reading .message. */ }
  };
  win.addEventListener("error", capture, { passive: true });
  win.addEventListener("unhandledrejection", capture, { passive: true });
  buffers.set(win, read);
  return read;
}

const field = value => typeof value === "string" && /^[\w.-]{1,32}$/.test(value) ? value : "";
export function sanitizeContext(raw = {}) {
  const route = typeof raw.route === "string" ? raw.route.split(/[?#]/, 1)[0] : "";
  // Browser family and major version only. Omit OS, model and platform details.
  const browser = typeof raw.ua === "string" && raw.ua.match(/\b(?:Edg|OPR|Firefox|FxiOS|CriOS|(?:Headless)?Chrome|Version|^Safari)\/\d{1,4}\b/g);
  return {
    route: /^\/(?!\/)[\w./-]{0,159}$/.test(route) ? route : "/",
    viewport: typeof raw.viewport === "string" && /^\d{1,5}x\d{1,5}$/.test(raw.viewport) ? raw.viewport : "",
    version: field(raw.version),
    mode: field(raw.mode) || "page",
    difficulty: field(raw.difficulty),
    fps: Number.isFinite(raw.fps) && raw.fps >= 0 ? Math.round(raw.fps) : null,
    ua: browser ? browser.at(-1).replace("Version/", "Safari/").replace("Headless", "") : "",
    errors: Array.isArray(raw.errors) ? raw.errors.slice(-8).map(summary).filter(Boolean) : [],
  };
}

const draftKey = (game, source) => "botbento.arcade.report." + source + "." + game;
export function readDraft(storage, game, source) {
  try {
    const draft = JSON.parse(storage?.getItem(draftKey(game, source)));
    if (typeof draft?.message === "string" && Array.isArray(draft.tags) &&
        categories.some(name => name.toLowerCase() === draft.category)) return draft;
  } catch { /* Storage may be blocked or contain a damaged draft. */ }
}

export async function sendReport({ game, source, category, message, tags, context }, service, storage) {
  const key = draftKey(game, source);
  const draft = JSON.stringify({ category, message, tags });
  const body = JSON.stringify({ game, source, category, message, tags, context: sanitizeContext(context) });
  try {
    if (service) {
      const response = await fetch(service + "/v1/reports", {
        method: "POST", headers: { "Content-Type": "application/json" }, body,
        credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000),
      });
      const result = response.status === 201 && await response.json();
      if (result?.ok && typeof result.id === "string" && result.id) {
        try { storage?.removeItem(key); } catch {}
        return { id: result.id };
      }
    }
  } catch { /* Offer a retry even when the network drops mid-request. */ }
  try {
    storage?.setItem(key, draft);
    if (storage) return { saved: true };
  } catch {}
  return { saved: false };
}

// The site and player load different stylesheets. Keep the shared controls
// with this lazy dialog so neither initial page nor offline copy needs them.
const styles = `<style>
.quick-report{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
.quick-report fieldset{border:0;padding:0;margin:0;min-width:0;display:flex;flex-wrap:wrap;gap:6px}
.quick-report legend{padding:0 0 7px;font-size:14px;font-weight:650}
.quick-report label{position:relative;cursor:pointer}
.quick-report input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer}
.quick-report label span{display:block;padding:9px 12px;border-radius:99px;border:1px solid #ffffff29;font-size:13px;font-weight:600}
.quick-report input[type=radio]+span{background:var(--stone);border-color:transparent}
.quick-report input:checked+span{background:#ccff0014;color:var(--acid);border-color:var(--acid)}
.quick-report input[type=radio]:checked+span{background:var(--acid);color:var(--ink)}
.quick-report input:focus-visible+span{outline:2px solid var(--paper);outline-offset:2px}
.quick-report textarea{width:100%;display:block;padding:12px;resize:vertical;border:1px solid #ffffff36;border-radius:14px;background:var(--bg);color:inherit;font-size:16px;line-height:1.4}
.quick-report small{display:flex;justify-content:space-between;gap:8px;margin-top:5px;color:#b7bac0}
.quick-report summary{padding:4px 0;color:#c8cad0;font-size:13px}
.quick-report pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 0;padding:12px;border-radius:12px;background:var(--bg);font-size:12px;user-select:text}
.quick-report .actions{justify-content:flex-end}
.quick-report button:disabled{opacity:.55;cursor:default}
@media(max-width:440px),(max-height:660px){
  .sheetinner:has(.quick-report){padding:16px;gap:12px}
  .quick-report{gap:10px}
  .quick-report label span{font-size:12px;padding:7px 9px}
  .quick-report .bright{flex:auto}
}
@media(max-height:620px){
  .sheetinner:has(.quick-report){padding:12px;gap:8px}
  .sheetinner:has(.quick-report) .kicker{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}
  .sheetinner:has(.quick-report) h2{font-size:22px;margin-top:2px}
  .quick-report{gap:8px}
  .quick-report fieldset{gap:4px}
  .quick-report legend{padding-bottom:4px;font-size:13px}
  .quick-report label span{padding:6px 8px}
  .quick-report textarea{height:62px;padding:7px 9px}
  .quick-report summary{font-size:12px;padding:1px 0}
}
</style>`;

export async function openQuickReport({ game, title, source, service, context, onOpen, onClose, storage }) {
  const { modal, sheet, toast, copy, store } = await import("./ui.js");
  if (sheet.open) return;
  if (storage === undefined) storage = store();
  const draft = readDraft(storage, game, source);
  const info = sanitizeContext({
    ...context, route: location.pathname, viewport: innerWidth + "x" + innerHeight,
    version: typeof __ART_VERSION__ === "string" ? __ART_VERSION__ : "",
    ua: navigator.userAgent, errors: buffers.get(window)?.() ?? context?.errors,
  });
  const pill = (name, value, label, checked) => `<label><input type="${name === "category" ? "radio" : "checkbox"}" name="${name}" value="${value}"${checked ? " checked" : ""}><span>${label}</span></label>`;
  const previous = document.activeElement;
  onOpen?.();
  modal("Quick Report", `${styles}<form class="quick-report">
    <fieldset><legend>Category</legend>${categories.map(name => pill("category", name.toLowerCase(), name, (draft?.category ?? "bug") === name.toLowerCase())).join("")}</fieldset>
    <fieldset><legend>Quick tags</legend>${Object.entries(tags).map(([key, label]) => pill("tag", key, label, draft?.tags.includes(key))).join("")}</fieldset>
    <div><textarea name="message" rows="3" required minlength="8" maxlength="1200" aria-label="Describe what happened" aria-describedby="report-count" placeholder="Describe what happened…"></textarea>
      <small id="report-count"><span>8 characters minimum</span><output></output></small></div>
    <details><summary>Technical info attached (no personal data)</summary><pre>${esc(JSON.stringify({ game, ...info }, null, 2))}</pre></details>
    <p role="status" hidden></p>
    <div class="actions"><button type="button" class="button soft" hidden>Copy report</button>
      <button type="submit" class="button bright" title="Ctrl or ⌘ + Enter">${icon("flag", 17)}<span>Send report</span></button></div>
  </form>`, esc(title), () => {
    previous?.focus({ preventScroll: true });
    onClose?.();
  });
  const form = sheet.querySelector(".quick-report"), message = form.elements.message;
  const submit = form.querySelector("[type=submit]"), copyButton = form.querySelector("[type=button]");
  const notice = form.querySelector("p");
  const status = text => { notice.textContent = text; notice.hidden = false; };
  const update = () => {
    form.querySelector("output").textContent = message.value.length + " / 1200";
    submit.disabled = message.value.trim().length < 8 || message.value.length > 1200;
  };
  if (draft) {
    message.value = draft.message;
    status("Unsent draft restored from this device.");
  }
  message.oninput = update;
  update();
  message.focus({ preventScroll: true });
  form.onkeydown = event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      if (!submit.disabled) form.requestSubmit();
    }
  };
  const payload = () => {
    const data = new FormData(form);
    return { game, source, category: data.get("category"), message: message.value.trim(), tags: data.getAll("tag"), context: info };
  };
  copyButton.onclick = () => copy(JSON.stringify(payload(), null, 2), "Report copied");
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const report = payload();
    for (const el of form.elements) el.disabled = true;
    submit.querySelector("span").textContent = "Sending…";
    const result = await sendReport(report, service, storage);
    if (result.id) {
      if (form.isConnected) sheet.close();
      toast(`Report ${result.id} sent — thanks!`);
      return;
    }
    if (!form.isConnected) return;
    for (const el of form.elements) el.disabled = false;
    submit.querySelector("span").textContent = "Retry";
    copyButton.hidden = false;
    status(result.saved ? "Couldn’t send. Draft saved on this device. Reopen Quick Report to retry." : "Couldn’t send or save on this device. Copy your report before closing.");
  };
}
