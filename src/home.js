// The home page. The build prints its markup; this adds your own runs, friends,
// public scores, filters and the featured game.
import { titles as collection, best, featured, points } from "./catalog.js";
import { $, app, icon, modal, reduced, toast } from "./ui.js";
import { aura } from "./auras.js";
import { esc, loadReleases, renderChangelogHtml, repoLabel } from "./releases.js";
import { ago, playtime, readHistory } from "./history.js";
import { goals, nextMedal, standing, targets, tiers, topScore } from "./medals.js";
import { allGames, filteredGames, chips, connectTile, day, disc, gameChips, gameOf, homePage, library, modelCard, modelChips, models, playPage, rail, reel, spotlight, thumb, vista, waiting } from "./views.js";
import { empty, openShell, publicFeed, row, rows, runRow, service } from "./shell.js";

const SHOWN = 5;

export async function openHome() {
  if (!$("#game-rail")) app.innerHTML = homePage((await loadReleases()).external);
  const projects = [...$("#game-rail").querySelectorAll("[data-release]")].map(el => JSON.parse(el.dataset.release));
  const playable = allGames(projects);
  let focus = featured, gameFilter = "all", modelFilter = "all", who = null, circle = null, feed;
  const shell = openShell({ places: [["#games", ".bright"], ["#activity"], ["#library", ".game-open"], ["#updates"], ["#featured"], ["#models", ".model-open"]],
    onAccount: accountTile, onFriends: (data, show) => { circle = data ?? null; if (show) who = "friends"; recent(); } });
  const { storage, favorites, account, friends } = shell;
  const mine = () => standing(storage, readHistory(storage));

  // ---- Account tile ----
  function accountTile(current, note) {
    const tile = $("#account-tile");
    tile.classList.toggle("joined", Boolean(current));
    if (!current) { tile.innerHTML = connectTile(note); return; }
    const { stats } = mine();
    tile.innerHTML = `${shell.face(current, 48)}<h2>${esc(current.displayName)}</h2>
      <p>${stats.plays ? `${playtime(stats.seconds)} played, ${stats.medals} ${stats.medals === 1 ? "medal" : "medals"}.` : current.canSync ? "Scores and favorites sync with BotBento." : "Signed in on this browser."}</p>
      <div class="actions"><a class="button cream" href="https://app.botbento.com/" target="_blank" rel="noopener noreferrer">Open BotBento</a><button type="button" class="link" data-account>Account</button></div>`;
    tile.querySelector("[data-account]").onclick = shell.openAccount;
  }

  // ---- Activity ----
  let drawn = 0;
  async function recent() {
    const run = ++drawn;
    const panel = $("#recent"), body = panel.querySelector(".panel-body"), { runs } = readHistory(storage);
    who ??= runs.length ? "me" : "all";
    for (const b of panel.querySelectorAll("[data-seg]")) b.setAttribute("aria-pressed", String(b.dataset.seg === who));
    const tab = who, draw = html => { if (run === drawn) body.innerHTML = html; };
    if (tab === "me") {
      const last = gameOf(runs[0]?.game) ?? focus;
      draw(runs.length ? rows(runs.slice(0, SHOWN).map(r => runRow(r))) :
        empty("Your games show up here", "Finish a run and it’s listed with your score and time.", `<a class="button cream" href="${playPage(last.id)}">Play ${esc(last.title)}</a>`));
    } else if (tab === "all") {
      if (feed === undefined) draw(waiting());
      const data = feed ??= await publicFeed();
      draw(data?.recent.length ? rows(data.recent.slice(0, SHOWN).map(r => runRow(r, r.name))) :
        data ? empty("Every board is open", "Finish a run and yours is the first score here.") : empty("Scores are taking a break", "Your own games are still saved on this device."));
    } else {
      // Friends to move come first: that needs no answer from the account's own list.
      const bring = friends.waiting();
      if (!bring && !circle && friends.known()) {
        draw(waiting());
        let list;
        try { list = await friends.read(); } catch (e) { draw(empty("Friends can’t load", esc(e.message))); return; }
        if (run !== drawn) return;
        circle = list;
      }
      if (bring) {
        draw(empty("Bring your friends along", "You added friends in this browser before you connected. Move them to your BotBento account to see them everywhere.", '<button type="button" class="button cream" data-move>Move them</button>'));
      } else if (!circle?.code && !circle?.friends.length) {
        draw(empty("Play with people you know", "Send one link. You’ll see each other’s games, best scores and play time.", '<button type="button" class="button cream" data-invite>Invite a friend</button>'));
      } else {
        const plays = circle.friends.flatMap(f => (f.plays ?? []).map(p => ({ ...p, by: friends.nameOf(f) }))).sort((a, b) => b.at - a.at);
        draw((plays.length ? rows(plays.slice(0, SHOWN).map(p => runRow(p, p.by))) :
          empty(circle.friends.length ? "Nothing new yet" : "Waiting for your friend", circle.friends.length ? "Your friends’ next games appear here." : "When they open your link, their games appear here.")) +
          `<div class="panel-foot"><span>${circle.friends.length} ${circle.friends.length === 1 ? "friend" : "friends"}</span><button type="button" class="link" data-friends>Manage</button></div>`);
      }
      const invite = body.querySelector("[data-invite]"), manage = body.querySelector("[data-friends]");
      const move = body.querySelector("[data-move]");
      if (move) move.onclick = () => shell.moveFriends(move);
      if (invite) invite.onclick = () => shell.inviteFriend(invite);
      if (manage) manage.onclick = () => shell.manageFriends(circle);
    }
  }
  const scoreRow = (g, top) => {
    // The boards here are Standard, so compare your Standard best.
    const own = g.id === "lantern" ? topScore(storage, g) : best(storage, g, "standard");
    return row({ id: g.id, title: g.title, note: top ? top.name : "Nobody yet. Be the first.", value: top ? points(top.score) : "–",
      side: own ? (top && own >= top.score ? '<span class="top-run">You lead</span>' : "You " + points(own)) : top ? ago(top.at) : "" });
  };
  async function scores() {
    const body = $("#scores .panel-body");
    feed ??= await publicFeed();
    if (!feed) { body.innerHTML = empty("Scores are taking a break", "Try again in a moment."); $("[data-all-scores]").hidden = true; return; }
    const played = readHistory(storage).games;
    const list = [...library].sort((a, b) => Boolean(feed.tops[b.id]) - Boolean(feed.tops[a.id]) || (played[b.id]?.last ?? 0) - (played[a.id]?.last ?? 0) || (feed.tops[b.id]?.at ?? 0) - (feed.tops[a.id]?.at ?? 0));
    body.innerHTML = rows(list.slice(0, SHOWN).map(g => scoreRow(g, feed.tops[g.id])));
    $("[data-all-scores]").onclick = () => modal("High scores", rows(list.map(g => scoreRow(g, feed.tops[g.id]))), "On Standard");
  }
  const goalRow = g => `<div class="goal${g.done >= g.goal ? " won" : ""}"><span class="disc${g.done >= g.goal ? " check" : " off"}">${icon(g.done >= g.goal ? "check" : "trophy", 18)}</span><b>${g.name}<small>${g.note}</small></b><em>${g.done >= g.goal ? "Done" : g.done + " of " + g.goal}</em><span class="bar"><i style="--share:${(g.done / g.goal).toFixed(3)}"></i></span></div>`;
  const medalRow = ({ game, score }) => {
    const next = nextMedal(game.id, score);
    return `<div class="goal${next ? "" : " won"}">${thumb(game.id)}<b>${esc(game.title)}<small>${next ? next.tier[0].toUpperCase() + next.tier.slice(1) + " medal" : "All three medals"}</small></b><em>${next ? points(score) + " of " + points(next.goal) : points(score)}</em><span class="bar"><i style="--share:${(next?.share ?? 1).toFixed(3)}"></i></span></div>`;
  };
  function achievements() {
    const { games, stats, goals: list } = mine();
    const close = games.filter(g => g.medals < 3).sort((a, b) => (nextMedal(b.game.id, b.score).share - nextMedal(a.game.id, a.score).share) || library.indexOf(a.game) - library.indexOf(b.game));
    const open = list.filter(g => g.done < g.goal).sort((a, b) => b.done / b.goal - a.done / a.goal);
    const won = [1, 2, 3].map(tier => games.reduce((n, g) => n + (g.medals >= tier), 0));
    $("#medals .panel-body").innerHTML = `<div class="tally"><strong>${stats.medals}<small>of ${games.length * 3} medals</small></strong>${tiers.map((t, i) => `<span>${disc(t, won[i] > 0)}${won[i]}</span>`).join("")}</div>
      ${close.slice(0, 2).map(medalRow).join("")}${[...open, ...list.filter(g => g.done >= g.goal)].slice(0, 2).map(goalRow).join("")}`;
    $("[data-all-medals]").onclick = () => modal("Achievements", `<div>${list.map(goalRow).join("")}</div><h3>Medals</h3><div>${games.map(medalRow).join("")}</div>`, `${stats.medals} of ${games.length * 3} medals`);
  }
  for (const b of $("#recent").querySelectorAll("[data-seg]")) b.onclick = () => { who = b.dataset.seg; recent(); };

  // ---- Games ----
  const shownGames = () => filteredGames(playable, gameFilter, favorites);
  const bests = () => Object.fromEntries(library.map(g => [g.id, topScore(storage, g)]));
  function games() {
    const el = $("#game-rail"), list = shownGames();
    $("#library-title").textContent = gameFilter === "coop" ? "Co-Op & 2P" : gameChips(0).find(([key]) => key === gameFilter)[1].replace(/^All$/, "All games");
    el.innerHTML = list.length ? rail(list, favorites, bests()) : `<div class="empty-filter"><p>No favorites yet. Press the star on a game to keep it here.</p><button type="button" class="button soft">Show all games</button></div>`;
    if (!list.length) el.querySelector("button").onclick = () => filterGames("all");
  }
  // The chip that is on also says how many games it found.
  const gameButtons = () => { $("#game-filters").innerHTML = chips(gameChips(filteredGames(playable, "fav", favorites).length, playable.length).map(([key, label, n]) => [key, label, n ?? (key === gameFilter && shownGames().length)]), gameFilter); };
  function filterGames(next) {
    gameFilter = next;
    gameButtons();
    $(`#game-filters [data-filter="${next}"]`).focus({ preventScroll: true });
    // Tiles that stay glide to their new place.
    if (reduced || !document.startViewTransition) return games();
    const name = on => { for (const el of app.querySelectorAll("#game-rail .game")) el.style.viewTransitionName = on ? "tile-" + el.dataset.game : ""; };
    name(true);
    const move = document.startViewTransition(() => { games(); name(true); });
    move.ready.catch(() => {}); // the next filter came before this one had settled
    move.finished.finally(() => name(false));
  }
  $("#game-filters").onclick = e => { const b = e.target.closest("[data-filter]"); if (b) filterGames(b.dataset.filter); };

  // ---- 3D models ----
  const modelButtons = () => { $("#asset-filters").innerHTML = chips(modelChips(favorites.count("asset:") + favorites.count("component:")), modelFilter); };
  function assets() {
    const list = modelFilter === "fav" ? models.filter(m => favorites.has(m.key)) : models;
    $("#asset-grid").innerHTML = list.length ? list.map(m => modelCard(m, favorites.has(m.key))).join("") : `<div class="empty-filter"><p>No favorite models yet. Press the star on a model to keep it here.</p></div>`;
  }
  $("#asset-filters").onclick = e => { const b = e.target.closest("[data-filter]"); if (!b) return; modelFilter = b.dataset.filter; modelButtons(); assets(); $(`#asset-filters [data-filter="${modelFilter}"]`).focus({ preventScroll: true }); };
  const openModel = async id => (await import("./model-sheet.js")).model(id, { account, favorites, onFav: shell.toggleFav });
  $("#asset-grid").onclick = e => { const b = e.target.closest("[data-model]"); if (b) openModel(b.dataset.model); };

  shell.onFavorites = () => {
    gameButtons();
    modelButtons();
    if (gameFilter === "fav") games();
    if (modelFilter === "fav") assets();
  };

  // ---- Featured game ----
  // Fade the next picture in over the last one, once it is ready to draw.
  function select(g) {
    if (focus === g) return;
    focus = g;
    const art = $(".art"), holder = document.createElement("div");
    holder.innerHTML = vista(g);
    const next = holder.querySelector("img");
    const fade = (box, img, ms) => {
      box.append(img.closest("picture") ?? img);
      const old = [...box.children].slice(0, -1);
      if (reduced) return old.forEach(x => x.remove());
      img.animate({ opacity: [0, getComputedStyle(img).opacity] }, { duration: ms, easing: "ease-out" }).finished.then(() => old.forEach(x => x.remove()), () => {});
    };
    const place = () => {
      if (focus !== g) return;
      fade(art, next, 320);
      fade($(".aura"), Object.assign(new Image(), { src: aura(g.id), alt: "" }), 700);
    };
    next.decode().then(place, place);
    hero();
    // The covers stay put until the choice leaves them, so a press keeps its focus.
    const covers = $("#hero-reel"), now = covers.querySelector(`[data-feature="${g.id}"]`);
    if (!now) covers.innerHTML = reel(g);
    else for (const b of covers.children) b === now ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current");
  }
  function hero() {
    $(".hero-text").innerHTML = spotlight(focus, topScore(storage, focus));
    const together = $("#hero-multi");
    if (together) together.onclick = async () => (await import("./arena-panel.js")).quickMultiplayerModal(focus, { account });
  }
  const turn = step => select(library[(library.indexOf(focus) + step + library.length) % library.length]);
  $("#previous").onclick = () => turn(-1);
  $("#next").onclick = () => turn(1);
  $("#hero-reel").onclick = e => { const b = e.target.closest("[data-feature]"); if (b) select(gameOf(b.dataset.feature)); };
  $("#party").onclick = async () => (await import("./arena-panel.js")).inviteBotModal(focus.id === "lantern" ? featured : focus, { account });
  $("#make-remix").onclick = async () => (await import("./gallery.js")).remix(focus, {}, null, account);

  // ---- Showcases ----
  $("#featured")?.addEventListener("click", async e => {
    const card = e.target.closest("[data-showcase]"), button = e.target.closest("button");
    if (!card || !button || button.dataset.fav) return;
    if (button.dataset.report) {
      try {
        const { openQuickReport } = await import("./report-ui.js");
        await openQuickReport({ game: button.dataset.report, title: card.querySelector("h3").textContent, source: "showcase", service, storage });
      } catch { toast("Couldn’t load Quick report. Please try again."); }
      return;
    }
    const item = (await loadReleases()).external.find(x => x.id === card.dataset.showcase);
    if (!item) return toast("This project can’t load right now.");
    const has = name => name in button.dataset;
    if (has("shots")) return (await import("./lightbox.js")).lightbox([{ large: item.cover, alt: item.coverAlt || item.title }, ...item.gallery.map(s => ({ large: s.url, alt: s.caption }))]);
    if (has("changelog")) return changelog(item);
    if (has("share")) return (await import("./ui.js")).share("./showcase-" + item.id + ".html", item.title, item.tagline);
    if (has("bot")) return (await import("./arena-panel.js")).inviteBotModal({ ...item, isShowcase: true }, { account, mode: "recreate-edit" });
    const [{ showcaseImportPayload }, { openInBotBento }] = await Promise.all([import("./model-sheet.js"), import("./studio-bridge.js")]);
    openInBotBento(showcaseImportPayload(item), { target: has("studio") ? "studio" : "project", account });
  });
  function changelog(item) {
    modal(esc(item.title), `<div class="arena release-sheet"><div class="meta-pills"><span class="badge accent">v${esc(item.version)}</span><span class="badge">${esc(item.status)}</span>${item.releasedAt ? `<span class="badge">Updated ${day(item.releasedAt)}</span>` : ""}${item.repository ? `<span class="badge">${esc(item.repoVisibility === "private" ? "Private source" : repoLabel(item.repository))}</span>` : ""}</div>
      <div class="changelog-body">${renderChangelogHtml(item)}</div><div class="actions"><a class="button soft" href="./showcase-${esc(item.id)}.html">View project</a></div></div>`, "Updates");
  }

  shell.refresh = () => {
    feed = circle = undefined;
    recent();
    scores();
    achievements();
    accountTile(account.current());
    if (Object.values(bests()).some(Boolean)) games();
    hero();
  };
  shell.start();
  shell.refresh();

  const places = { "#library": 1, "#games": 1, "#activity": 1, "#updates": 1, "#models": 1, "#featured": 1 };
  function openHash() {
    const asset = /^#asset-([a-z-]+)$/.exec(location.hash)?.[1];
    if (asset && (collection.some(g => g.id === asset) || ["iris", "iris-six"].includes(asset))) openModel(asset);
    else if (places[location.hash]) shell.scrollTo(location.hash.slice(1), false);
  }
  addEventListener("hashchange", openHash, { signal: shell.signal });
  openHash();
}
