// What the home page and every game page share: account, favorites, friends,
// the game finder, the header and quick moves between pages.
import { localForm } from "./local-form.js";
import { markPlace } from "./back.js";
import { points } from "./catalog.js";
import { $, $$, app, sheet, icon, action, modal, copy, share, toast, reduced, store } from "./ui.js";
import { accountAction, CONNECT_UNAVAILABLE, createAccount } from "./account.js";
import { createFavorites } from "./favorites.js";
import { createFriends, inviteCode, inviteLink } from "./friends.js";
import { arcadeService, autoScoreEnabled, setAutoScore } from "./online.js";
import { esc } from "./releases.js";
import { ago, playtime, readHistory } from "./history.js";
import { connectButton, gameOf, library, pageLink, playPage, thumb } from "./views.js";
import { topScore } from "./medals.js";
import { createPadMenu, padBadge } from "./gamepad.js";

const levelName = { relaxed: "Relaxed", standard: "Standard", expert: "Expert" };
export const service = arcadeService(location.origin, import.meta.env.VITE_ARCADE_SERVICE);

let feed;
/** Scores from the public leaderboards, joined by the Arcade service. */
export const publicFeed = () => (feed ??= !service ? Promise.resolve(null) :
  fetch(service + "/v1/feed", { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000) })
    .then(r => (r.ok ? r.json() : null)).catch(() => null)
    .then(data => (Array.isArray(data?.recent) && data.tops ? data : null)));

/** A line in a list. Everything a stranger's browser sent is escaped here. */
export function row({ id, title, note, value, side = "", mine = false, href, lead }) {
  const inner = `${lead ?? thumb(id)}<span><b>${esc(title)}</b><small>${esc(note)}</small></span><span class="value"><b>${esc(value)}</b><small>${side}</small></span>`;
  return href === null ? `<div class="row${mine ? " mine" : ""}">${inner}</div>` :
    `<a class="row${mine ? " mine" : ""}" href="${esc(href ?? pageLink(id))}" data-game-link="${esc(id)}">${inner}</a>`;
}
const clock = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + " min";
export function runRow(run, who = "") {
  const g = gameOf(run.game);
  if (!g) return "";
  return row({
    id: run.game, title: g.title, note: [who, run.game === "lantern" ? "" : levelName[run.level], run.seconds ? clock(run.seconds) : ""].filter(Boolean).join(" · ") || g.genre,
    value: run.score ? points(run.score) : "Finished",
    side: (run.first ? `<span class="top-run">High score</span> · ` : "") + ago(run.at),
  });
}
export const rows = list => `<div class="rows">${list.join("")}</div>`;
export const empty = (title, text, button = "") => `<div class="empty"><div><b>${title}</b><p>${text}</p></div>${button}</div>`;

/** places: the page's sections in order, each as [selector, what to mark there]. */
export function openShell({ onAccount, onFriends, places = [], onBack } = {}) {
  const storage = store(), ctl = new AbortController(), { signal } = ctl;
  const favorites = createFavorites(storage), account = createAccount(storage, window, signal);
  markPlace(window, signal);
  const friends = createFriends({ storage, account });
  const shell = { storage, favorites, account, friends, signal, toggleFav, scrollTo, manageFriends, inviteFriend, moveFriends, openAccount, connect, face };

  // ---- Favorites ----
  function toggleFav(key, name) {
    const version = account.identityVersion(), saved = favorites.toggle(key);
    paintFavorites();
    account.syncFavorite(key, saved).then(({ synced }) => {
      if (version !== account.identityVersion() || saved !== favorites.has(key)) return;
      if (account.isSignedIn() && !synced) toast("Favorites couldn't sync. Check your connection.");
      else if (saved) toast(synced ? `Saved ${name} to BotBento favorites` : `Saved ${name} on this device`);
      else toast(`Removed ${name} from favorites`);
    });
  }
  // Update stars where they are, so focus and pictures stay put.
  function paintFavorites() {
    for (const btn of app.querySelectorAll("[data-fav]")) {
      const saved = favorites.has(btn.dataset.fav);
      if (btn.classList.contains("saved") === saved) continue;
      btn.classList.toggle("saved", saved);
      btn.setAttribute("aria-pressed", String(saved));
      btn.setAttribute("aria-label", `${saved ? "Remove" : "Save"} ${btn.dataset.favName} ${saved ? "from" : "to"} favorites`);
      btn.title = saved ? "Remove from favorites" : "Save to favorites";
      btn.innerHTML = icon(saved ? "starFill" : "star", 18);
    }
    shell.onFavorites?.();
  }
  shell.paintFavorites = paintFavorites;

  // ---- Account ----
  let connectNote = "", identity = account.identityVersion();
  function face(current, size) {
    return current.avatarUrl
      ? `<img class="acct-avatar" width="${size}" height="${size}" style="--size:${size}px" src="${esc(current.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="acct-avatar" style="--size:${size}px" aria-hidden="true">${esc([...current.displayName][0].toUpperCase())}</span>`;
  }
  const help = $("#connect-help");
  function dismissHelp(restore = false) {
    help.replaceChildren();
    if (restore) $("#account-slot button")?.focus({ preventScroll: true });
  }
  document.addEventListener("pointerdown", event => {
    if (help.firstChild && !event.target.closest?.(".header-actions")) dismissHelp();
  }, { signal });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && help.firstChild && !sheet.open) {
      event.preventDefault();
      dismissHelp(true);
    }
  }, { signal });
  help.addEventListener("click", event => {
    if (event.target.closest("[data-dismiss]")) dismissHelp(true);
  }, { signal });

  // A failed sign-in stays actionable without taking the player out of the game.
  async function connect(button) {
    if (button.hasAttribute("aria-busy")) return;
    const label = button.innerHTML;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Checking…";
    if (!button.closest("#connect-help")) dismissHelp();
    const showStatus = message => {
      if (signal.aborted || account.current() || !button.isConnected) return;
      if (button.closest("#account-tile")) {
        const focused = document.activeElement === button;
        connectNote = message;
        renderAccount();
        if (focused) $("#account-tile [data-connect]")?.focus({ preventScroll: true });
      } else if (message === CONNECT_UNAVAILABLE) {
        const focused = document.activeElement === button;
        help.innerHTML = `<div class="connect-panel">
          <img src="./favicon.svg" alt="" width="36" height="36">
          <div><strong>${navigator.onLine === false ? "You’re offline" : "Can’t reach BotBento"}</strong>
          <p>Your progress is saved on this device.</p></div>
          <div class="connect-options"><button type="button" class="button soft" data-dismiss>Keep playing</button>
            <button type="button" class="button bright" data-connect>Try again</button></div>
        </div>`;
        if (focused) $("#connect-help [data-connect]").focus({ preventScroll: true });
      } else {
        dismissHelp();
        toast(message);
      }
    };
    try {
      await accountAction(account, "connect", showStatus, window, signal);
    } catch {
      showStatus(CONNECT_UNAVAILABLE);
    } finally {
      if (button.isConnected) {
        button.removeAttribute("aria-busy");
        button.innerHTML = label;
      }
    }
  }
  function renderAccount() {
    const current = account.current();
    if (current) {
      dismissHelp();
      connectNote = "";
      $("#account-slot").innerHTML = `<button type="button" class="button soft account-btn" aria-label="BotBento account, ${esc(current.displayName)}">${face(current, 26)}<span>${esc(current.displayName)}</span></button>`;
      $(".account-btn").onclick = openAccount;
    } else if (!$("#account-slot [data-connect]")) {
      $("#account-slot").innerHTML = connectButton;
    }
    onAccount?.(current, connectNote);
    // Each account has its own friends. Never leave the last one's on screen.
    if (identity !== account.identityVersion()) {
      identity = account.identityVersion();
      if (sheet.open && $("[data-circle]")) sheet.close();
      onFriends?.();
    }
  }
  function openAccount() {
    const current = account.current();
    if (!current) return;
    modal(esc(current.displayName), `<div class="arena">
      <p class="eyeline">@${esc(current.handle)} · ${current.embedded ? "Connected in BotBento" : current.canSync ? "Connected" : "Signed in on this browser"}</p>
      <div class="acct-stats"><div><b>${favorites.count()}</b><small>Favorites</small></div><div><b>${current.bots.length}</b><small>Linked bots</small></div><div><b>${current.hasScoreSeed ? "Synced" : "Local"}</b><small>Score ID</small></div></div>
      <label class="toggle-row"><input type="checkbox" id="auto-score" ${autoScoreEnabled(storage) ? "checked" : ""}> Automatically submit verified best scores</label>
      <div class="actions"><a class="button bright" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/projects">${action("folder", "My projects")}</a>
        <a class="button soft" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/?intent=studio">${action("sparkles", "Open Studio")}</a></div>
      <div class="actions"><button type="button" class="button text" id="sign-out">Sign out</button></div></div>`, "BotBento account");
    $("#auto-score").onchange = e => toast(setAutoScore(storage, e.target.checked) ? "Scores are saved automatically" : "Automatic scores are paused");
    $("#sign-out").onclick = () => { account.signOut(); sheet.close(); toast("Signed out. Favorites on this device stay here."); };
  }

  // ---- Friends ----
  async function inviteFriend(button) {
    button?.setAttribute("aria-busy", "true");
    try {
      const data = await friends.invite();
      onFriends?.(data);
      manageFriends(data);
    } catch (e) { toast(e.message); } finally { button?.removeAttribute("aria-busy"); }
  }
  async function moveFriends(button) {
    button.setAttribute("aria-busy", "true");
    try {
      const data = await friends.move();
      toast("Your friends are in your account now");
      onFriends?.(data);
    } catch (e) { toast(e.message); button.removeAttribute("aria-busy"); }
  }
  async function manageFriends(data) {
    data ??= await friends.read().catch(e => { toast(e.message); return null; });
    if (!data) return;
    const link = data.code && inviteLink(data.code, new URL("./", document.baseURI));
    modal("Friends", `<div class="arena" data-circle>
      <p>Friends see your recent games, best scores and play time. They know you as <b>${esc(data.name ?? "")}</b>.</p>
      ${link ? `<div class="field"><input readonly aria-label="Your invite link" value="${esc(link)}"><button type="button" class="button bright" id="copy-invite">${action("copy", "Copy")}</button>${navigator.share ? `<button type="button" class="round" id="send-invite" aria-label="Send your link" title="Send">${icon("share", 18)}</button>` : ""}</div>` : ""}
      ${data.friends.length ? `<div class="rows">${data.friends.map(f => `<div class="row" data-friend="${esc(f.id)}"><span class="acct-avatar" style="--size:38px" aria-hidden="true">${esc([...friends.nameOf(f)][0].toUpperCase())}</span>
        <span><b>${esc(friends.nameOf(f))}</b><small>${playtime(Object.values(f.seconds ?? {}).reduce((a, b) => a + b, 0))} played</small></span>
        <button type="button" class="link" data-rename>Rename</button><button type="button" class="link" data-remove>Remove</button></div>`).join("")}</div>` : `<p class="fine">Nobody here yet. Send your link to a friend. When they open it, you both appear on each other’s list.</p>`}
      ${link ? `<div class="actions"><button type="button" class="button text" id="new-link">Make a new link</button><button type="button" class="button text" id="stop-sharing">Stop sharing</button></div>` : ""}</div>`, "BotBento Arcade");
    const redo = async (work, done) => {
      try { const next = await work(); if (done) toast(done); onFriends?.(next); if (sheet.open) manageFriends(next); } catch (e) { toast(e.message); }
    };
    if ($("#copy-invite")) $("#copy-invite").onclick = () => copy(link, "Link copied. Send it to a friend.");
    if ($("#send-invite")) $("#send-invite").onclick = () => share(link, "BotBento Arcade", "Add me in BotBento Arcade and we’ll see each other’s scores.");
    if ($("#new-link")) $("#new-link").onclick = () => redo(() => friends.invite(true), "New link ready. The old one no longer works.");
    if ($("#stop-sharing")) $("#stop-sharing").onclick = () => redo(async () => { const next = await friends.leave(); sheet.close(); return next; }, "Your friends list is closed");
    for (const el of $$("[data-friend]")) {
      const f = data.friends.find(x => x.id === el.dataset.friend);
      el.querySelector("[data-remove]").onclick = () => redo(() => friends.remove(f.id), "Removed");
      el.querySelector("[data-rename]").onclick = () => {
        el.innerHTML = `<form class="field" style="flex:1"><input maxlength="24" aria-label="Name for this friend" value="${esc(friends.nameOf(f))}"><button type="submit" class="button soft">Save</button></form>`;
        const form = el.firstElementChild;
        form.firstElementChild.select();
        localForm(form, () => { friends.rename(f.id, form.firstElementChild.value); onFriends?.(data); manageFriends(data); });
      };
    }
  }
  function openInvite() {
    const code = inviteCode(location.hash);
    if (!code) return;
    history.replaceState(null, "", location.pathname + location.search);
    modal("Add a friend", `<div class="arena"><p>You’ll see each other’s recent games, best scores and play time. Names are made up by the Arcade, and you can stop at any time.</p>
      <div class="actions"><button type="button" class="button bright" id="add-friend">${action("users", "Add friend")}</button><button type="button" class="button text" id="not-now">Not now</button></div></div>`, "Invitation");
    $("#not-now").onclick = () => sheet.close();
    $("#add-friend").onclick = async e => {
      const button = e.currentTarget;
      button.setAttribute("aria-busy", "true");
      try { const data = await friends.add(code); sheet.close(); toast(`${data.added} is now your friend`); onFriends?.(data, true); }
      catch (err) { toast(err.message); button.removeAttribute("aria-busy"); }
    };
  }

  // ---- Finder ----
  function find() {
    if (sheet.open) return;
    const played = readHistory(storage).games;
    const byLast = [...library].sort((a, b) => (played[b.id]?.last ?? 0) - (played[a.id]?.last ?? 0));
    modal("Find a game", `<div class="finder"><input type="text" id="finder" role="combobox" aria-expanded="true" aria-controls="found" aria-label="Game name or type" placeholder="Name or type" autocomplete="off" spellcheck="false" enterkeyhint="go"><div class="rows" id="found" role="listbox"></div></div>`);
    const input = $("#finder"), list = $("#found");
    let at = 0, hits = [];
    const mark = next => {
      at = Math.max(0, Math.min(hits.length - 1, next));
      [...list.children].forEach((el, i) => { el.setAttribute("aria-selected", String(i === at)); if (i === at) { el.scrollIntoView({ block: "nearest" }); input.setAttribute("aria-activedescendant", el.id); } });
    };
    const gameType = g => {
      if (!g.coop) return g.genre;
      const mode = g.coop.kind === "coop-versus" || g.coop.supportsVersus ? "Co-Op / Versus" : g.coop.kind === "versus" ? "Versus" : "Co-Op";
      return g.genre + " · 2P " + mode + (g.coop.onlineLockstep ? " · Online" : "");
    };
    const draw = () => {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      hits = byLast.filter(g => {
        const fields = [g.title, gameType(g), g.tagline, g.assetName];
        if (g.coop) fields.push("2 player local", g.coop.localLabel, g.coop.onlineLabel, g.coop.camera);
        const text = fields.join(" ").toLowerCase().replaceAll("co-op", "co-op coop");
        return words.every(w => text.includes(w));
      });
      list.innerHTML = hits.map(g => { const score = topScore(storage, g); return row({ id: g.id, title: g.title, note: gameType(g), value: score ? points(score) : "", side: score ? "Your best" : "" }); }).join("") || '<p class="fine" style="padding:14px 10px">No game with that name.</p>';
      [...list.querySelectorAll("a")].forEach((el, i) => { el.setAttribute("role", "option"); el.id = "hit-" + i; el.tabIndex = -1; });
      mark(0);
    };
    input.oninput = draw;
    input.onkeydown = e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); mark(at + (e.key === "ArrowDown" ? 1 : -1)); }
      if (e.key === "Enter" && hits[at]) { e.preventDefault(); list.children[at].click(); }
    };
    draw();
    input.focus({ preventScroll: true });
  }

  // ---- Moves between places ----
  function scrollTo(id, smooth = true) {
    const target = document.getElementById(id);
    if (!target) return false;
    target.scrollIntoView({ block: "start", behavior: smooth && !reduced ? "smooth" : "auto" });
    return true;
  }
  const fetched = new Set();
  function prefetch(link) {
    const href = link?.href.split("#")[0];
    if (!href || fetched.has(href) || navigator.connection?.saveData) return;
    fetched.add(href);
    document.head.append(Object.assign(document.createElement("link"), { rel: "prefetch", href }));
  }
  for (const type of ["pointerover", "focusin", "touchstart"])
    document.addEventListener(type, e => prefetch(e.target.closest?.("a[data-game-link],.crumbs a")), { signal, passive: true });
  document.addEventListener("click", e => {
    const el = e.target.closest?.("[data-find],[data-connect],[data-fav],a[data-place],a[data-game-link]");
    if (!el || e.defaultPrevented) return;
    if ("find" in el.dataset) return find();
    if ("connect" in el.dataset) return connect(el);
    if (el.dataset.fav) return toggleFav(el.dataset.fav, el.dataset.favName);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    if (el.dataset.place && scrollTo(el.dataset.place)) { e.preventDefault(); history.replaceState(null, "", "./#" + el.dataset.place); }
    // The picture that was pressed grows into the cover of the next page.
    if (el.dataset.gameLink) {
      const picture = el.closest(".game")?.querySelector("img") ?? (el.closest(".box") && $(".vista"));
      if (picture) picture.style.viewTransitionName = "cover";
    }
  }, { signal });
  document.addEventListener("pointerover", e => { if (e.target.closest?.("[data-connect]")) void account.canConnect(); }, { signal, passive: true });
  document.addEventListener("keydown", e => {
    if (e.target.closest?.("input,textarea,select,[contenteditable]") || e.altKey) return;
    if ((e.key === "/" && !e.metaKey && !e.ctrlKey) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); find(); }
  }, { signal });
  addEventListener("pageshow", e => {
    if (!e.persisted) return;
    for (const img of app.querySelectorAll('img[style*="view-transition-name"]')) img.style.viewTransitionName = "";
    feed = undefined;
    shell.refresh?.();
  }, { signal });
  addEventListener("hashchange", openInvite, { signal });
  const top = $(".top"), stick = () => top.classList.toggle("stuck", scrollY > 8);
  addEventListener("scroll", stick, { signal, passive: true });
  stick();
  if (document.querySelectorAll(".tabs,.top nav").length && $("#library")) {
    const seen = new Map();
    const spy = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) seen.set(target.id, isIntersecting);
      const here = ["models", "updates", "library", "activity"].find(id => seen.get(id));
      for (const a of $$("[data-place]")) a.dataset.place === here ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current");
    }, { rootMargin: "-35% 0px -55%" });
    for (const id of ["activity", "library", "updates", "models"]) spy.observe(document.getElementById(id));
  }

  // ---- Controller ----
  // The shoulder buttons step through the sections. The bar at the bottom names
  // the buttons, and the page's styles show it only while a controller is in use.
  function section(step) {
    const line = Math.min(innerHeight * .5, 420);
    const here = places.map(([where, what = "a[href],button"]) => ({ el: app.querySelector(where), what })).filter(p => p.el);
    const inside = here.findIndex(p => p.el.contains(document.activeElement));
    const next = here[(inside >= 0 ? inside : here.findLastIndex(p => p.el.getBoundingClientRect().top <= line)) + step];
    if (!next) return;
    next.el.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
    (next.el.querySelector(next.what) ?? next.el.querySelector("a[href],button"))?.focus({ preventScroll: true, focusVisible: true });
  }
  function legend(family) {
    let bar = $(".pad-legend");
    if (!bar) {
      bar = Object.assign(document.createElement("div"), { className: "pad-legend" });
      bar.setAttribute("aria-hidden", "true");
      document.body.append(bar);
    }
    const key = name => `<kbd>${padBadge(name, family)}</kbd>`;
    bar.innerHTML = `<span>${key("a")}Select</span><span>${key("b")}Back</span>${places.length ? `<span>${key("lb")}${key("rb")}Sections</span>` : ""}`;
  }
  shell.pad = createPadMenu({
    root: app, signal, onFamily: legend, onTab: section,
    first: () => $(".hero .bright"),
    onBack: onBack ?? (() => { if (scrollY > 8) { window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" }); $(".hero .bright")?.focus({ preventScroll: true, focusVisible: true }); } }),
  });

  shell.start = () => {
    account.onFavorites((list, connected) => { if (favorites.setAccount(connected ? list : null)) paintFavorites(); });
    account.listen(renderAccount);
    renderAccount();
    paintFavorites();
    if (account.justConnected()) toast("Connected as " + account.current().displayName);
    openInvite();
  };
  return shell;
}
export { playPage };
