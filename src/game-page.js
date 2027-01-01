// One game's page. The build prints it; this adds your score, time and medals,
// the leaderboard, friends and the pictures.
import { points } from "./catalog.js";
import { $, $$, app, share, toast } from "./ui.js";
import { esc } from "./releases.js";
import { ago, playtime, readHistory } from "./history.js";
import { career, medalCount, tiers, topScore } from "./medals.js";
import { scoreBoard } from "./online.js";
import { shots } from "./shots.js";
import { disc, gameOf, gamePage, medalRows, waiting } from "./views.js";
import { empty, openShell, row, rows, service } from "./shell.js";

export async function openGame(id) {
  const g = gameOf(id);
  if (!$(".stats")) app.innerHTML = gamePage(g);
  let level = "standard", circle;
  const shell = openShell({ places: [[".hero", ".bright"], ["#screenshots"], ["#board"], ["#updates"], [".parts"], [".rail"]], onBack: () => $(".crumbs a").click(),
    onAccount: () => mine(), onFriends: data => { circle = data; board(); } });
  const { storage, account, friends } = shell;
  const stat = (name, value, note) => { const el = $(`[data-stat="${name}"]`); el.querySelector("dd").innerHTML = value; if (note) el.querySelector(".note").innerHTML = note; };

  function mine() {
    const score = topScore(storage, g), log = readHistory(storage).games[id], medals = medalCount(id, score);
    const own = id === "blockzero" ? career(storage, account.current()?.handle) : null;
    const runs = (log?.plays ?? 0) + (own?.matches ?? 0);
    stat("best", score ? points(score) : "–", score ? "On this device" : "No run yet");
    stat("time", playtime(log?.seconds ?? 0), log?.last ? "Last " + ago(log.last) : "On this device");
    stat("runs", points(runs), own?.matches ? `${points(own.matches)} ${own.matches === 1 ? "match" : "matches"}, ${points(own.wins)} won` : "&nbsp;");
    stat("medals", `<span class="discs">${tiers.map((t, i) => disc(t, i < medals)).join("")}</span>`, medals + " of 3");
    $(".medal-list").innerHTML = medalRows(id, score);
    if (own) {
      let won = 0;
      for (const li of $$(".awards li")) {
        const done = own.count(li.dataset.count) >= Number(li.dataset.goal);
        li.classList.toggle("won", done);
        won += done;
      }
      $("[data-awards]").textContent = won + " of " + $$(".awards li").length;
    }
  }

  const place = n => `<span class="rank">${n}</span>`;
  let turn = 0;
  async function board() {
    const body = $("#board .panel-body"), run = ++turn;
    const scores = service && scoreBoard(id + "/" + level, storage, service, x => x, account);
    for (const b of $$("#board [data-seg]")) b.setAttribute("aria-pressed", String(b.dataset.seg === level));
    if (!body.querySelector(".row:not(.ghost)")) body.innerHTML = waiting();
    const [data, list] = await Promise.all([scores ? scores.read().catch(() => null) : null, circle ?? (friends.known() ? friends.read().catch(() => undefined) : undefined)]);
    if (run !== turn) return;
    circle = list;
    const name = scores?.name(), top = data?.rows[0];
    if (level === "standard") stat("top", top ? points(top.score) : "–", top ? esc(top.name) : data ? "Be the first" : "Offline");
    const circleRows = (list?.friends ?? []).filter(f => f.best?.[id]).sort((a, b) => b.best[id] - a.best[id]).slice(0, 5)
      .map((f, i) => row({ id, title: friends.nameOf(f), note: playtime(f.seconds?.[id] ?? 0) + " played", value: points(f.best[id]), lead: place(i + 1), href: null }));
    body.innerHTML = (!data ? empty("Scores are taking a break", "Your best is still saved on this device.") :
      top ? rows(data.rows.slice(0, 8).map(r => row({ id, title: r.name, note: r.name === name ? "You" : "", value: points(r.score), lead: place(r.rank), mine: r.name === name, href: null }))) :
        empty("This board is open", "Finish a run on this difficulty and yours is the first score.")) +
      (circleRows.length ? `<div class="panel-foot"><b>Friends</b><button type="button" class="link" data-friends>Manage</button></div>${rows(circleRows)}` : "");
    const manage = body.querySelector("[data-friends]");
    if (manage) manage.onclick = () => shell.manageFriends(circle);
  }
  for (const b of $$("#board [data-seg]")) b.onclick = () => { level = b.dataset.seg; board(); };

  const load = { arena: () => import("./arena-panel.js"), gallery: () => import("./gallery.js"), model: () => import("./model-sheet.js"), box: () => import("./lightbox.js") };
  app.addEventListener("click", async e => {
    const el = e.target.closest("[data-together],[data-share],[data-remix],[data-bot],[data-model],[data-shot],[data-report]");
    if (!el) return;
    const has = name => name in el.dataset;
    if (has("report")) {
      try {
        const { openQuickReport } = await import("./report-ui.js");
        await openQuickReport({ game: id, title: g.title, source: "game-page", service, storage });
      } catch { toast("Couldn’t load Quick report. Please try again."); }
    } else if (has("shot")) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      (await load.box()).lightbox(shots[id], Number(el.dataset.shot));
    } else if (has("together")) {
      (await load.arena()).quickMultiplayerModal(g, { account });
      if (g.coop?.onlineLockstep) $("#join-code")?.focus();
    }
    else if (has("bot")) (await load.arena()).inviteBotModal(g, { account });
    else if (has("remix")) (await load.gallery()).remix(g, {}, null, account);
    else if (has("model")) (await load.model()).model(id, { account, favorites: shell.favorites, onFav: shell.toggleFav });
    else share("./games/" + id, g.title, g.tagline);
  }, { signal: shell.signal });

  // This button is pre-rendered. Only offer it once its click handler is bound.
  app.querySelector("[data-together]")?.removeAttribute("disabled");
  shell.refresh = () => { mine(); board(); };
  shell.start();
  board();
  const jump = () => { const at = /^#(updates|screenshots|board|medals|controls|about)$/.exec(location.hash)?.[1]; if (at) shell.scrollTo(at, false); };
  addEventListener("hashchange", jump, { signal: shell.signal });
  jump();
}
