import { watchKey } from "./watch-key.js";

const key = /^[0-9a-f]{32}$/;
export function entryMode(hash) {
  if (hash === "#solo" || hash === "#host") return { mode: hash.slice(1) };
  const pair = /^#(watch|race|join)=([0-9a-f]{32})$/.exec(hash);
  if (pair) return { mode: pair[1], key: pair[2] };
  return { mode: /^#(?:watch|race|join)(?:=|$)/i.test(hash) ? "invalid" : "menu" };
}

export async function viewerLink(race) {
  const url = new URL(race);
  const entry = entryMode(url.hash);
  if (entry.mode !== "race") throw new TypeError("Expected a player invite");
  url.hash = "watch=" + await watchKey(entry.key);
  return url.href;
}

// Only the app frame that explicitly announces a chat can receive a draft.
// The app resolves the current conversation locally. No room information
// enters the game, and no links are sent until a player presses Share.
const appOrigin = "https://app.botbento.com";
export function chatShare(win, signal) {
  if (!win.parent || win.parent === win || win.location.origin !== "https://arcade.botbento.com") return null;
  let active = false;
  const listeners = new Set();
  win.addEventListener("message", e => {
    if (e.source !== win.parent || e.origin !== appOrigin || e.data?.type !== "botbento.arcade.chat.v1") return;
    active = e.data.enabled === true;
    for (const callback of listeners) callback(active);
  }, {signal});
  win.parent.postMessage({type: "botbento.arcade.ready.v1"}, appOrigin);
  return {
    listen(callback) {
      listeners.add(callback);
      callback(active);
      return () => listeners.delete(callback);
    },
    draft(mode, token) {
      if (!active || signal.aborted || !["race", "watch"].includes(mode) ||
          typeof token !== "string" || !key.test(token)) return false;
      win.parent.postMessage({ type: "botbento.arcade.draft.v1", mode, token }, appOrigin);
      return true;
    },
  };
}

// Keep only a reference to the current player's log. No view data leaves
// the game until a watcher connects, and an idle room costs no extra traffic.
export function viewStream(emit) {
  let watchers = 0, latest, finished = false, last = -1;
  function push(sync) {
    if (watchers && latest?.ticks && (sync || latest.ticks !== last)) {
      emit({type:"view", run:latest});
      last = latest.ticks;
    }
  }
  return {
    get count() { return watchers; },
    roster(n) { watchers = Number.isInteger(n) && n > 0 && n <= 8 ? n : 0; },
    update(log) { if (!finished) { latest = log; push(false); } },
    sync() { push(true); },
    finish(log) { if (!finished) { latest = log; finished = true; emit({type:"finish", run:log}); } },
  };
}
