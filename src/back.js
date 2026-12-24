// Back from a game. If the page before was the home page or a game's page, go
// back to it: the browser still has it, at the same place in the list. A shared
// link has no such page before it, so the link itself leads to the game's page.
// Addresses of earlier pages are hidden (Referrer-Policy: no-referrer), so each
// of our pages leaves its place in this tab's history instead.
const PLACE = "botbento.arcade.place.v1";
export function markPlace(win = window, signal) {
  const mark = () => {
    try {
      const key = win.navigation?.currentEntry?.key;
      if (key) win.sessionStorage.setItem(PLACE, key);
    } catch {}
  };
  mark();
  win.addEventListener("pageshow", mark, { signal });
  win.navigation?.addEventListener("currententrychange", mark, { signal });
}
export function comesFromArcade(win = window) {
  try {
    const before = win.navigation.entries()[win.navigation.currentEntry.index - 1]?.key;
    return Boolean(before) && before === win.sessionStorage.getItem(PLACE);
  } catch { return false; }
}
export function backLink(link, win = window) {
  link?.addEventListener("click", e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || win !== win.top || !comesFromArcade(win)) return;
    e.preventDefault();
    win.history.back();
  });
}
