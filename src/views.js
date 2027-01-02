// The markup of the home page and the game pages. The build prints these into
// the HTML files, so people see the page before any script runs. No browser
// globals here. home.js and game-page.js bring the pages to life.
import { titles, featured, points, repo } from "./catalog.js";
import { avifSet, brand, coverSet, heroSizes } from "./brand.js";
import { icon, action } from "./icons.js";
import { bentoRows, categories, genres, hasMultiplayer } from "./gallery-filters.js";
import { esc, repoLabel, safeHttpsUrl } from "./releases.js";
import { shots } from "./shots.js";
import { notes, latest, added, runLength } from "./notes.js";
import { targets, tiers } from "./medals.js";
import { aura } from "./auras.js";
import { coopConfig } from "./coop.js";

// The strongest key art gets the wide tiles.
const order = ["blockzero", "kazedrift", "crumbcircuit", "bentokitchen", "mosslight", "turbokart", "starlight", "pawsfury", "ironroad", "nitrowash", "coastline", "ironveil", "ionwake", "wreckforge", "starvault", "afterglow", "apexgt", "breakwater", "skyloom", "sunspire", "frostline", "lantern"];
export const library = [...titles].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
export const gameOf = id => titles.find(g => g.id === id);
export const pageLink = id => "./games/" + id;
export const playPage = id => "./" + id + ".html";
export const nameOf = g => esc(g.title);
// These covers carry their own title. The pages print it, so use the plain art.
export const plainArt = { blockzero: "./covers/blockzero-art.webp" };
export const artOf = g => plainArt[g.id] ?? g.cover;
const blank = 'target="_blank" rel="noopener noreferrer"';

export const day = (value, year = true) => {
  const date = new Date(value + "T12:00:00Z");
  return isNaN(date) ? esc(value) : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
};
const picture = (id, sizes, img) => `<picture><source type="image/avif" srcset="${avifSet(id)}" sizes="${sizes}">${img}</picture>`;
/** The large picture behind a game's name. */
export const vista = (g, sizes = heroSizes) => picture(g.id, sizes,
  `<img class="vista" data-game="${g.id}" fetchpriority="high" alt="${esc(g.assetName)} in ${nameOf(g)}" src="${artOf(g)}" srcset="${coverSet(g.id, artOf(g))}" sizes="${sizes}">`);
export const pageSizes = "(max-width:1560px) 100vw, 1464px";
export const thumb = (id, size = 52) =>
  `<img class="thumb" loading="lazy" alt="" width="${size}" height="${Math.round(size * .72)}" src="./covers/compact/${esc(id)}.webp">`;

export function pin(key, name, saved, classes = "tool") {
  return `<button type="button" class="${classes}${saved ? " saved" : ""}" data-fav="${esc(key)}" data-fav-name="${esc(name)}" aria-pressed="${saved}" aria-label="${saved ? "Remove" : "Save"} ${esc(name)} ${saved ? "from" : "to"} favorites" title="${saved ? "Remove from favorites" : "Save to favorites"}">${icon(saved ? "starFill" : "star", 18)}</button>`;
}

const places = [["library", "Games", "grid"], ["activity", "Activity", "activity"], ["updates", "Updates", "news"], ["models", "3D models", "box"]];
const glow = g => `<div class="aura" aria-hidden="true"><img src="${aura(g.id)}" alt=""></div>`;
export const connectButton = '<button type="button" class="button cream" data-connect><span>Connect<span class="wide-only"> BotBento</span></span></button>';

const header = () => `<header class="top"><div class="wrap">${brand}
  <nav aria-label="Arcade">${places.map(([id, label]) => `<a href="./#${id}" data-place="${id}">${label}</a>`).join("")}</nav>
  <div class="header-actions">
    <button type="button" class="find" data-find aria-label="Find a game">${icon("search", 18)}<span>Find a game</span><kbd aria-hidden="true">/</kbd></button>
    <div id="account-slot">${connectButton}</div>
    <div id="connect-help" aria-live="polite"></div>
  </div></div></header>`;

const tabs = `<nav class="tabs" aria-label="Quick links">${places.slice(0, 3).map(([id, label, glyph]) =>
  `<a href="./#${id}" data-place="${id}">${icon(glyph, 20)}<span>${label}</span></a>`).join("")}<button type="button" data-find>${icon("search", 20)}<span>Find</span></button></nav>`;

const footer = `<footer>${brand}<div class="links">
  <a href="https://botbento.com/" ${blank}>BotBento</a>
  <a href="https://app.botbento.com/projects" ${blank}>Projects</a>
  <a href="./library.html">Asset Library</a>
  <a href="https://app.botbento.com/assets" ${blank}>BotBento assets</a>
  <a href="${repo}" ${blank}>Source</a>
  <a href="./artifacts/manifest.json" ${blank}>For bots</a>
  <a href="./llms.txt" ${blank}>LLMs guide</a>
  <a href="${repo}/blob/main/LICENSE" ${blank}>License</a></div></footer>`;

// ---- Home ----

/** The words over the featured picture. */
export const spotlight = (g, best = 0) => `<p class="genre">${tag(esc(g.genre))}${coopConfig(g) ? tag(pair(g), " mode") : ""}${online(g)}${best ? `<span>Your best ${points(best)}</span>` : ""}</p>
  <h1>${nameOf(g)}</h1><p>${esc(g.intro)}</p>
  <div class="actions">
    <a class="button bright" href="${playPage(g.id)}">${action("play", "Play now")}</a>
    <a class="button glass" href="${pageLink(g.id)}" data-game-link="${g.id}">Game page</a>
    ${hasMultiplayer(g) ? `<button type="button" class="button glass" id="hero-multi" aria-label="Play ${nameOf(g)} together">${action("users", "Play together")}</button>` : ""}
  </div>`;

// Labels for the kind of game and the ways to play it. The space keeps them
// apart when they are read aloud.
const tag = (text, kind = "") => `<span class="tag${kind}">${text}</span> `;
const online = g => hasMultiplayer(g) ? tag("Online") : "";
const pair = g => coopConfig(g).kind === "versus" ? "2P Versus" : "2P Co-Op";

const REEL = 5;
/** The covers beside the arrows: the five featured games around this one. */
export function reel(g) {
  const from = Math.min(Math.floor(library.indexOf(g) / REEL) * REEL, library.length - REEL);
  return library.slice(from, from + REEL).map(x => `<button type="button" data-feature="${x.id}"${x === g ? ' aria-current="true"' : ""} aria-label="Show ${nameOf(x)}" title="${nameOf(x)}"><img loading="lazy" alt="" width="72" height="48" src="./covers/compact/${x.id}.webp"></button>`).join("");
}

function capabilities(g) {
  const coop = coopConfig(g);
  if (!coop) return "";
  return `<span class="capabilities"><span>${pair(g)}</span>${coop.camera === "shared" ? "" : "<span>Split-Screen</span>"}<span>2 Joysticks</span></span>`;
}

// Releases use HTTPS in the public feed. Resolve our own build relative to
// the Arcade so a preview or a portable copy stays on its own origin.
function playHref(item) {
  if (/^(?:https:\/\/arcade\.botbento\.com|\.)?\/fursan-play\/(?:index\.html)?$/.test(item.playUrl))
    return "./fursan-play/index.html";
  return safeHttpsUrl(item.playUrl);
}

export function allGames(projects) {
  const external = projects.filter(item => playHref(item) && !gameOf(item.id));
  return [...external, ...library];
}
const favoriteKey = g => (g.playUrl ? "showcase:" : "game:") + g.id;
export function filteredGames(list, filter, favorites) {
  if (filter === "fav") return list.filter(g => favorites.has(favoriteKey(g)));
  if (!categories[filter]) return list;
  return list.filter(g => g.playUrl ? (g.genre || "").toLowerCase().includes(filter) : categories[filter].matches(g));
}

/** One tile. It opens the game's page, and its round button starts the game. */
export function tile(g, { wide = false, saved = false, best = 0, plain = false } = {}) {
  if (g.playUrl) {
    // Keep just enough of the release for local filtering of the static rail.
    const { id, title, titleAr, genre, cover, playUrl } = g;
    return `<div class="game playable${wide ? " wide" : ""}" data-game="${esc(id)}"
      data-release="${esc(JSON.stringify({ id, title, titleAr, genre, cover, playUrl }))}">
      <a class="game-open" href="./showcase-${esc(g.id)}.html">
        <img loading="lazy" alt="" src="${esc(g.cover)}">
        <span class="game-name"><b>${nameOf(g)}</b>${g.titleAr ? `<span lang="ar" dir="rtl">${esc(g.titleAr)}</span>` : ""}<small>${esc(g.genre)}</small></span>
      </a>
      <a class="go bright" href="${esc(playHref(g))}" aria-label="Play ${nameOf(g)}">Play</a>
      ${pin(favoriteKey(g), g.title, saved)}
    </div>`;
  }
  return `<div class="game${wide ? " wide" : ""}" data-game="${g.id}">
    <a class="game-open" href="${pageLink(g.id)}" data-game-link="${g.id}">
      ${picture(g.id, wide ? "(max-width:1000px) 96vw, 48vw" : "(max-width:1000px) 48vw, 24vw", `<img loading="lazy" alt="" src="./covers/card/${g.id}.webp">`)}
      ${capabilities(g)}
      <span class="game-name"><b>${nameOf(g)}</b><small>${best ? `<span class="kind">${esc(g.genre)} · </span>Best ${points(best)}` : esc(g.genre)}</small></span>
    </a>
    <a class="go" href="${playPage(g.id)}" aria-label="Play ${nameOf(g)}" title="Play">${icon("play", 18)}</a>
    ${plain ? "" : pin("game:" + g.id, g.title, saved)}
  </div>`;
}
export function rail(list, favorites, scores = {}) {
  const wide = bentoRows(list.length);
  return list.map((g, i) => tile(g, { wide: wide[i], saved: Boolean(favorites?.has(favoriteKey(g))), best: scores[g.id] })).join("");
}

/** The newest news without repeats: two from the latest game, then one from each. */
export function headlines(limit = 6) {
  const seen = new Set(), count = {};
  let lead;
  return titles.flatMap(g => notes[g.id].map((note, at) => ({ ...note, id: g.id, at })))
    .sort((a, b) => b.date.localeCompare(a.date) || order.indexOf(a.id) - order.indexOf(b.id) || a.at - b.at)
    .filter(note => {
      if (note.title === "A page of its own") return false;
      lead ??= note.id;
      if (seen.has(note.text) || (count[note.id] ?? 0) >= (note.id === lead ? 2 : 1)) return false;
      seen.add(note.text);
      return (count[note.id] = (count[note.id] ?? 0) + 1);
    })
    .slice(0, limit);
}
const news = note => {
  const shot = shots[note.id][note.at % shots[note.id].length];
  return `<a class="news" href="${pageLink(note.id)}#updates" data-game-link="${note.id}">
    <img loading="lazy" alt="" width="640" height="360" src="${shot.small}">
    <span><small>${nameOf(gameOf(note.id))} · <time datetime="${note.date}">${day(note.date, false)}</time></small><b>${esc(note.title)}</b><span>${esc(note.text)}</span></span></a>`;
};

export const waiting = (n = 5) => `<div class="rows" aria-hidden="true">${'<div class="row ghost"><i></i><span><b></b><small></small></span></div>'.repeat(n)}</div>`;
export const segments = (name, options, current) => `<div class="segments" role="group" aria-label="${name}">${options.map(([key, label]) =>
  `<button type="button" data-seg="${key}" aria-pressed="${key === current}">${label}</button>`).join("")}</div>`;

const reportButton = (item, classes) => `<button type="button" class="${classes}" data-report="${esc(item.id)}" aria-label="Report an issue or idea for ${esc(item.title)}" title="Report">${icon("flag", 18)}</button>`;

export const showcase = item => {
  const href = playHref(item);
  const hidden = item.repoVisibility === "private";
  const newest = item.changelog?.[0]?.sections?.[0]?.items?.[0] || item.recentCommits?.[0]?.summary || "";
  return `<article class="showcase" data-showcase="${esc(item.id)}">
    <button type="button" class="showcase-cover" data-shots aria-label="View ${esc(item.title)} pictures">
      <img src="${esc(item.cover)}" alt="${esc(item.coverAlt)}" loading="lazy">
      ${item.gallery?.length ? `<span>${icon("image", 15)} ${item.gallery.length + 1} pictures</span>` : ""}
    </button>
    <div class="showcase-body">
      <h3>${esc(item.title).replaceAll("-", "&#8209;")}${item.titleAr ? ` <span class="title-ar" lang="ar" dir="rtl">${esc(item.titleAr)}</span>` : ""}</h3>
      <p class="lead">${esc(item.tagline)}</p>
      <p>${esc(item.description)}</p>
      <small>${[item.genre, item.engine?.split(" · ")[0], "v" + item.version, item.releasedAt && "updated " + day(item.releasedAt)].filter(Boolean).map(esc).join(" · ")}</small>
      ${newest ? `<p class="latest"><b>New in this version</b> ${esc(newest)}</p>` : ""}
      <div class="actions">
        ${href ? `<a class="button bright" href="${esc(href)}">${action("play", "Play now")}</a>` : ""}
        <a class="button cream" href="./showcase-${esc(item.id)}.html">View project</a>
        <button type="button" class="button soft" data-changelog>Changelog</button>
        ${hidden ? "" : `<button type="button" class="button soft" data-studio>Add to Studio</button>
        <button type="button" class="button soft" data-project>Add to Project</button>
        <button type="button" class="button soft" data-bot>Invite a bot</button>
        ${item.repository ? `<a class="button text" ${blank} href="${esc(item.repository)}">${action("code", repoLabel(item.repository) || "Source")}</a>` : ""}`}
        ${item.project ? `<a class="button text" ${blank} href="${esc(item.project)}">BotBento project</a>` : ""}
        <span class="extras"><button type="button" class="tool" data-share aria-label="Share ${esc(item.title)}" title="Share">${icon("share", 18)}</button>
        ${reportButton(item, "tool")}
        ${pin("showcase:" + item.id, item.title, false)}</span>
      </div>
    </div>
  </article>`;
};

function lens(n) {
  const cuts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return `<circle cx="${+(50 + 34 * Math.cos(a)).toFixed(2)}" cy="${+(50 + 34 * Math.sin(a)).toFixed(2)}" r="${n === 8 ? 9 : 10.5}"/>`;
  }).join("");
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="var(--panel)"><circle cx="50" cy="50" r="17"/>${cuts}</g></svg>`;
}
const modelArt = id => `<img loading="lazy" alt="" width="1060" height="750" src="./covers/${id}-model.webp">`;
export const models = [
  ...library.map(g => ({ key: "asset:" + g.id, name: g.assetName, from: g.title, href: g.id, art: modelArt(g.id) })),
  ...[["iris", 8], ["iris-six", 6]].map(([id, n]) => ({ key: "component:" + id, name: "Signal lens, " + n + " openings", from: "Breakwater", href: id, art: lens(n) })),
];
export const modelCard = ({ key, name, from, href, art }, saved = false) => `<div class="model">
  <button type="button" class="model-open" data-model="${esc(href)}"><span class="model-art">${art}</span><b>${esc(name)}</b><small>${esc(from)}</small></button>
  ${pin(key, name, saved)}</div>`;
export const chips = (list, current) => list.map(([key, label, n]) =>
  `<button type="button" class="pill" data-filter="${key}" aria-pressed="${current === key}">${label}${n ? `<span>${n}</span>` : ""}</button>`).join("");
export const gameChips = (n, total = titles.length) => [["all", "All", total], ...Object.entries(categories).map(([key, c]) => [key, c.label]), ["fav", "Favorites", n]];
export const modelChips = n => [["all", "All", models.length], ["fav", "Favorites", n]];

export const connectTile = (note = "") => `<img src="./favicon.svg" width="48" height="48" alt="">
  <h2>Take your scores with you</h2>
  <p role="status">${note ? esc(note) : "Connect BotBento and your best scores and favorites follow you to any device."}</p>
  <button type="button" class="button ink" data-connect>${note ? "Try again" : "Connect BotBento"}</button>`;

export function homePage(projects = []) {
  const g = featured, games = allGames(projects);
  return `${glow(g)}${header()}<div class="wrap">
    <section id="games" class="box" aria-label="Featured game">
      <div class="hero">
        <div class="art">${vista(g)}</div>
        <div class="hero-text" aria-live="polite">${spotlight(g)}</div>
        <div class="hero-nav"><div class="reel" id="hero-reel" role="group" aria-label="Featured games">${reel(g)}</div><button id="previous" type="button" class="round" title="Previous game" aria-label="Previous game">${icon("back")}</button><button id="next" type="button" class="round" title="Next game" aria-label="Next game">${icon("next")}</button></div>
      </div>
      <div id="account-tile" class="account">${connectTile()}</div>
      <div class="party">
        <img loading="lazy" alt="" src="./covers/afterglow-model.webp" width="1060" height="750">
        <h2>Play with your bot</h2>
        <p>Ask it to join you, test a game or rebuild it.</p>
        <button type="button" class="button cream" id="party">Invite a bot</button>
      </div>
    </section>
    <section id="activity" aria-label="Activity">
      <div class="panel" id="recent"><div class="panel-head"><h2>Recent games</h2>${segments("Whose games", [["me", "You"], ["friends", "Friends"], ["all", "Everyone"]], "all")}</div><div class="panel-body" aria-live="polite">${waiting()}</div></div>
      <div class="panel" id="scores"><div class="panel-head"><h2>High scores</h2><button type="button" class="link" data-all-scores>See all</button></div><div class="panel-body">${waiting()}</div></div>
      <div class="panel" id="medals"><div class="panel-head"><h2>Achievements</h2><button type="button" class="link" data-all-medals>See all</button></div><div class="panel-body">${waiting()}</div></div>
    </section>
    <section id="library" aria-labelledby="library-title">
      <div class="section-head"><h2 id="library-title">All games</h2><div class="chip-row" id="game-filters" role="group" aria-label="Filter games">${chips(gameChips(0, games.length), "all")}</div></div>
      <div class="rail" id="game-rail">${rail(games)}</div>
    </section>
    <section id="updates" aria-labelledby="updates-title">
      <div class="section-head"><h2 id="updates-title">Latest updates</h2></div>
      <div class="news-grid">${headlines().map(news).join("")}</div>
    </section>
    ${projects.length ? `<section id="featured" aria-labelledby="featured-title"><div class="section-head"><h2 id="featured-title">${projects.some(playHref) ? "Game showcases" : "In development"}</h2></div>${projects.map(showcase).join("")}</section>` : ""}
    <section id="models" aria-labelledby="models-title">
      <div class="section-head"><h2 id="models-title">3D models</h2><p>Turn one around, download the GLB or open it in Studio.</p>
        <div class="chip-row" id="asset-filters" role="group" aria-label="Filter models">${chips(modelChips(0), "all")}</div></div>
      <div class="model-grid" id="asset-grid">${models.map(m => modelCard(m)).join("")}</div>
    </section>
    <section class="make">
      <h2>Make your own edition</h2>
      <p>Explore our open-source games. Change the finish, swap a model or hand the whole project to your bot.</p>
      <div class="actions"><button type="button" class="button ink" id="make-remix">${action("mix", "Remix a game")}</button>
        <a class="button plain" href="${repo}" ${blank}>${action("external", "Browse source")}</a></div>
    </section>
    ${footer}</div>${tabs}`;
}

// ---- One game ----

export const disc = (tier, on = true) => `<span class="disc ${tier}${on ? "" : " off"}">${icon(on ? "starFill" : "star", 13)}</span>`;
export const medalRows = (id, best = 0) => targets[id].map((goal, i) => {
  const from = i ? targets[id][i - 1] : 0, share = Math.max(0, Math.min(1, (best - from) / (goal - from)));
  return `<li class="${share === 1 ? "won" : ""}">${disc(tiers[i], share === 1)}<span><b>${tiers[i][0].toUpperCase() + tiers[i].slice(1)}</b><small>${points(goal)} points</small></span>
    ${share === 1 ? `<em>Earned</em>` : `<span class="bar" role="img" aria-label="${Math.floor(share * 100)}% of the way"><i style="--share:${share.toFixed(3)}"></i></span>`}</li>`;
}).join("");

/** For an address that leads nowhere. It works without scripts. */
export const notFoundPage = () => `${glow(featured)}<div class="wrap lost">${brand}
    <section><h1>This page isn’t here</h1><p>The link may be old or have a typo. The games are all still in place.</p>
      <div class="actions"><a class="button bright" href="./#library">See all games</a><a class="button soft" href="./">Arcade home</a></div></section>
    <div class="rail four">${library.slice(0, 4).map(g => tile(g, { plain: true })).join("")}</div>${footer}</div>`;

const related = g => {
  const kind = Object.values(genres).find(c => c.matches(g));
  const rest = library.filter(x => x !== g);
  return [...rest.filter(x => kind?.matches(x)), ...rest.filter(x => !kind?.matches(x))].slice(0, 4);
};

const timeline = list => `<ol class="log">${list.map(e => `<li><time datetime="${e.date}">${day(e.date)}</time><div><h3>${esc(e.title)}</h3><p>${esc(e.text)}</p></div></li>`).join("")}</ol>`;

/** awards: Block Zero's own achievements, printed by the build. */
export function gamePage(g, { awards = [] } = {}) {
  const pictures = shots[g.id], log = notes[g.id], at = library.indexOf(g);
  const before = library[(at || library.length) - 1], after = library[(at + 1) % library.length];
  // A long history folds after the newest five. A short one stays open.
  const recent = log.length > 7 ? 5 : log.length;
  const multi = hasMultiplayer(g), twoOnly = coopConfig(g)?.twoOnly, [length, how = "On Standard"] = [runLength[g.id]].flat();
  const fact = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
  const stat = (id, name, value, note = "") => `<div data-stat="${id}"><dt>${name}</dt><dd>${value}</dd><dd class="note">${note}</dd></div>`;
  return `${glow(g)}${header()}<div class="wrap" data-game-page="${g.id}">
    <div class="crumbs"><a href="./#library">${icon("back", 17)}<span>All games</span></a>
      <span><a href="${pageLink(before.id)}" rel="prev" aria-label="Previous game, ${nameOf(before)}" title="${nameOf(before)}">${icon("back", 17)}</a><a href="${pageLink(after.id)}" rel="next" aria-label="Next game, ${nameOf(after)}" title="${nameOf(after)}">${icon("next", 17)}</a></span></div>
    <section class="hero stage" aria-label="${nameOf(g)}">
      <div class="art">${vista(g, pageSizes)}</div>
      <div class="hero-text"><p class="genre">${tag(esc(g.genre))}${capabilities(g)}
          ${online(g)}</p><h1>${nameOf(g)}</h1><p>${esc(g.tagline)}</p>
        <div class="actions"><a class="button bright" href="${playPage(g.id)}">${action("play", "Play now")}</a>
          ${g.coop ? `<a class="button glass" href="${playPage(g.id)}#local2p">${action("users", "Play 2P Local")}</a>` : ""}
          ${multi ? `<button type="button" class="button glass" data-together disabled>${g.coop?.onlineLockstep ? "Play Online / Join Code" : action("users", "Play together")}</button>` : ""}
          ${pin("game:" + g.id, g.title, false, "round glass")}
          <button type="button" class="round glass" data-share aria-label="Share ${nameOf(g)}" title="Share">${icon("share", 18)}</button>
          ${reportButton(g, "round glass")}</div></div>
    </section>
    <dl class="stats">
      ${stat("best", "Your best", "–", "No run yet")}
      ${stat("time", "Time played", "0 min", "On this device")}
      ${stat("runs", "Runs finished", "0", "&nbsp;")}
      ${stat("medals", "Medals", `<span class="discs">${tiers.map(t => disc(t, false)).join("")}</span>`, "0 of 3")}
      ${stat("top", "High score", "–", "&nbsp;")}
      ${stat("length", "One run", length, how)}
    </dl>
    <section id="screenshots" aria-labelledby="shots-title"><h2 id="shots-title">Screenshots</h2>
      <div class="shots n${pictures.length}">${pictures.map((s, i) => `<a href="${s.large}" data-shot="${i}"><img loading="${i ? "lazy" : "eager"}" alt="${esc(s.alt)}" width="640" height="360" src="${s.small}"${i ? "" : ` srcset="${s.small} 640w, ${s.large} 1600w" sizes="(max-width:760px) 88vw, 50vw"`}></a>`).join("")}</div></section>
    <div class="cols"><div class="story">
      <section id="about"><h2>About the game</h2><p class="lead">${esc(g.description)}</p>
        <div class="duo"><div><h3>Your goal</h3><p>${esc(g.objective)}</p></div><div><h3>Scoring</h3><p>${esc(g.scoring)}</p></div></div>
        <p class="fine">Spotted a bug or idea? <button type="button" class="link" data-report="${esc(g.id)}">Send a quick report</button></p></section>
      <section id="controls"><h2>Controls</h2><dl class="keys">${g.controls.map(c => `<div><dt><kbd>${esc(c.keys)}</kbd></dt><dd>${esc(c.label)}</dd></div>`).join("")}</dl>${multi ? '<p class="fine">On a phone or tablet, touch controls appear when you play.</p>' : ""}</section>
      <section id="updates"><h2>Updates</h2>${timeline(log.slice(0, recent))}${log.length > recent ? `<details class="earlier"><summary>${log.length - recent} earlier updates</summary>${timeline(log.slice(recent))}</details>` : ""}
        <a class="link" ${blank} href="https://github.com/djasha/botbento-arcade/commits/main/${esc(g.source.split("/main/")[1])}">Every change on GitHub</a></section>
    </div><aside>
      <section class="panel" id="board"><div class="panel-head"><h2>Leaderboard</h2>${g.id === "lantern" ? "" : segments("Difficulty", [["relaxed", "Relaxed"], ["standard", "Standard"], ["expert", "Expert"]], "standard")}</div><div class="panel-body" aria-live="polite">${waiting()}</div></section>
      <section class="panel" id="medals"><div class="panel-head"><h2>Medals</h2></div><ul class="medal-list">${medalRows(g.id)}</ul></section>
      ${awards.length ? `<section class="panel" id="awards"><div class="panel-head"><h2>Career</h2><small data-awards>0 of ${awards.length}</small></div><ul class="awards" tabindex="0" aria-label="Career achievements">${awards.map(a => `<li data-count="${esc(a.stat)}" data-goal="${a.goal}">${icon("star", 15)}<span><b>${esc(a.name)}</b><small>${esc(a.note)}</small></span></li>`).join("")}</ul></section>` : ""}
      <section class="panel facts"><div class="panel-head"><h2>Details</h2></div><dl>
        ${fact("Players", g.id === "blockzero" ? "Solo, private matches and servers" : twoOnly ? "Solo or two players, local or online" : multi ? "Solo, or up to 4 in a room" : "Solo")}
        ${fact("Released", day(added(g.id)))}${fact("Updated", day(log[0].date))}
        ${fact("Made with", esc(g.models.join(" and ")))}${fact("License", "MIT, open source")}</dl></section>
    </aside></div>
    <section class="parts" aria-label="Make it yours">
      <button type="button" class="part" data-model="${g.id}"><span class="model-art">${modelArt(g.id)}</span><span><h2>${esc(g.assetName)}</h2><p>${esc(g.assetDescription)}</p><b class="link">View in 3D</b></span></button>
      <div class="part make"><h2>Make your own ${nameOf(g)}</h2><p>${multi ? "Pick a finish and a difficulty, or give the whole project to your bot." : "Draw a garden of your own and send it as a puzzle."}</p>
        <div class="actions"><button type="button" class="button ink" data-remix>${action("mix", multi ? "Remix" : "Create a garden")}</button>${multi ? '<button type="button" class="button plain" data-bot>Invite a bot</button>' : ""}
          <a class="button plain" ${blank} href="${esc(g.source)}">Source</a><a class="button plain" href="./offline/${g.id}.html" download>Offline copy</a>
          ${twoOnly ? `<a class="button plain" href="./artifacts/${g.id}.zip" download>Game + model ZIP</a>` : ""}</div></div>
    </section>
    <section aria-labelledby="more-title"><h2 id="more-title">More games</h2><div class="rail four">${related(g).map(x => tile(x)).join("")}</div></section>
    ${footer}</div>${tabs}`;
}
