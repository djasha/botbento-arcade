import { titles as collection, featured, pretty, points, playLink, choicePrompt, best, repo, editionCode } from "./catalog.js";
import { app, sheet, icon, iconBtn, brand, action, modal, instructions, reduced, share, copy, toast, $, $$, store } from "./ui.js";
import { coverSet, heroSizes } from "./brand.js";
import "./gallery.css";
import { bentoRows, categories, hasMultiplayer } from "./gallery-filters.js";
import { offerFiles } from "./exports.js";
import { inviteBotModal, quickMultiplayerModal, buildBotInvitePrompt } from "./arena-panel.js";
import { accountAction, createAccount } from "./account.js";
import { createFavorites } from "./favorites.js";
import { autoScoreEnabled, setAutoScore } from "./online.js";
import { loadReleases, renderChangelogHtml, esc, repoLabel } from "./releases.js";
import { buildStudioImportUrl, openInBotBento } from "./studio-bridge.js";

const assetURL = "./artifacts/manifest.json";
const llmsURL = "./llms.txt";
const releasesURL = "./releases/catalog.json";
const choices = [
  ["#ffc24b", "Marigold"],
  ["#49cdae", "Sea glass"],
  ["#7061ff", "Iris"],
  ["#f267aa", "Rose"],
];
const day = (value) => {
  const date = new Date(value + "T12:00:00Z");
  return isNaN(date) ? esc(value) : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};
const actionLink = (url, what, glyph, classes = "soft", extra = "") =>
  '<a class="button ' + classes + '" href="' + esc(url) + '"' + (extra ? " " + extra : "") + ">" + action(glyph, what) + "</a>";

// The strongest key art gets the wide tiles.
const order = ["blockzero", "ironroad", "coastline", "ironveil", "ionwake", "wreckforge", "starvault", "afterglow", "apexgt", "breakwater", "skyloom", "sunspire", "frostline", "lantern"];
const library = [...collection].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

function pin(key, name, isFav, classes = "") {
  return `<button type="button" class="tool ${classes}${isFav ? " saved" : ""}" data-fav="${esc(key)}" data-fav-name="${esc(name)}" aria-pressed="${isFav}" aria-label="${isFav ? "Remove" : "Save"} ${esc(name)} ${isFav ? "from" : "to"} favorites" title="${isFav ? "Remove from favorites" : "Save to favorites"}">${icon(isFav ? "starFill" : "star", 17)}</button>`;
}

function assetCard({ key, name, from, href, art }, isFav) {
  return `<div class="model" data-asset-key="${esc(key)}">
    <button type="button" class="model-open" data-model="${esc(href)}">
      <span class="model-art">${art}</span>
      <b>${esc(name)}</b><small>${esc(from)}</small>
    </button>
    ${pin(key, name, isFav)}
  </div>`;
}

function gameImportPayload(g, base = document.baseURI) {
  return {
    kind: "game",
    id: g.id,
    title: g.title,
    license: "MIT",
    repoVisibility: "public",
    assetUrl: g.model ? new URL(g.model, base).href : null,
    sourceUrl: g.source,
    coverUrl: new URL(g.cover, base).href,
    pageUrl: new URL(playLink(g, {}, true), "https://arcade.botbento.com/").href,
  };
}

function showcaseImportPayload(item, base = document.baseURI) {
  return {
    kind: "showcase",
    id: item.id,
    title: item.title,
    license: item.license,
    repoVisibility: item.repoVisibility,
    sourceUrl: item.repository,
    coverUrl: new URL(item.cover, base).href,
    pageUrl: item.playUrl || "https://arcade.botbento.com/#featured",
  };
}

function assetImportPayload(id, g, src, label, base = document.baseURI) {
  return {
    kind: g ? "asset" : "component",
    id,
    title: label,
    license: "MIT",
    repoVisibility: "public",
    assetUrl: new URL(src, base).href,
    sourceUrl: g ? g.source : repo + "/tree/main/public/models",
    coverUrl: g ? new URL("./covers/" + g.id + "-model.webp", base).href : null,
    pageUrl: "https://arcade.botbento.com/#asset-" + id,
  };
}

export function showGallery(spotlights = {}) {
  let focus = featured;
  let gameFilter = "all";
  let assetFilter = "all";
  let releases = { updatedAt: "", external: [], games: {} };
  const storage = store();
  const ctl = new AbortController();
  const favorites = createFavorites(storage);
  const account = createAccount(storage, window, ctl.signal);

  document.body.className = "gallery";
  app.innerHTML = `
  <div class="wrap">
    <header class="top">${brand}
      <nav aria-label="Arcade">
        <a href="#library">Games</a>
        <a href="#featured" id="nav-featured" hidden>In development</a>
        <a href="#models">3D models</a>
        <a href="${repo}" target="_blank" rel="noopener noreferrer">Source</a>
      </nav>
      <div class="header-actions">
        <button type="button" class="round soft" id="share" aria-label="Share Arcade" title="Share Arcade">${icon("share", 18)}</button>
        <div id="account-slot"></div>
      </div>
    </header>
    <section id="games" class="box" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <div class="art"></div>
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav">${iconBtn("back", "Previous game", "previous")}${iconBtn("next", "Next game", "next")}</div>
      </div>
      <div id="account-tile"></div>
      <div class="party">
        <img loading="lazy" alt="" src="./covers/afterglow-model.webp" width="1060" height="750">
        <h2>Play with your bot</h2>
        <p>Ask it to join you, test a game or rebuild it.</p>
        <button type="button" class="button cream" id="party">Invite a bot</button>
      </div>
    </section>
    <div id="about"></div>
    <section id="library" aria-labelledby="library-title">
      <div class="section-head"><h2 id="library-title">All games</h2>
        <div class="chip-row" id="game-filters" role="group" aria-label="Filter games"></div>
      </div>
      <div class="rail" id="game-rail"></div>
    </section>
    <section id="featured" hidden aria-label="In development"></section>
    <section id="models" aria-labelledby="models-title">
      <div class="section-head"><h2 id="models-title">3D models</h2>
        <p>Turn one around, download the GLB or open it in Studio.</p>
        <div class="chip-row" id="asset-filters" role="group" aria-label="Filter models"></div>
      </div>
      <div class="model-grid" id="asset-grid"></div>
    </section>
    <section class="make">
      <h2>Make your own edition</h2>
      <p>Every game here is open source. Change the finish, swap a model or hand the whole project to your bot.</p>
      <div class="actions">
        <button type="button" class="button bright" id="make-remix">${action("mix", "Remix a game")}</button>
        ${actionLink(repo, "Browse source", "external", "soft", 'target="_blank" rel="noopener noreferrer"')}
      </div>
    </section>
    <footer>
      ${brand}
      <div class="actions">
        <a href="https://app.botbento.com/projects" target="_blank" rel="noopener noreferrer">BotBento projects</a>
        <a href="https://app.botbento.com/assets" target="_blank" rel="noopener noreferrer">Asset library</a>
        <a href="${releasesURL}" target="_blank" rel="noopener noreferrer">Changelog feed</a>
        <a href="${assetURL}" target="_blank" rel="noopener noreferrer">For bots</a>
        <a href="${llmsURL}" target="_blank" rel="noopener noreferrer">LLMs guide</a>
        <a href="${repo}/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">License</a>
      </div>
    </footer>
  </div>`;

  function handleSend(item, target) {
    const label = target === "studio" ? "BotBento Studio" : target === "clone" ? "BotBento Projects (clone)" : "BotBento Projects";
    const result = openInBotBento(item, { target, account });
    toast(result.mode === "embedded" ? `Requested import into ${label}` : `Opening ${label}…`);
  }

  function toggleFav(key, name) {
    const accountVersion = account.identityVersion();
    const saved = favorites.toggle(key);
    refreshFavoritesUi();
    account.syncFavorite(key, saved).then(({ synced }) => {
      if (accountVersion !== account.identityVersion() || saved !== favorites.has(key)) return;
      if (account.isSignedIn() && !synced) toast("Favorites couldn't sync. Check your connection.");
      else if (saved) toast(synced ? `Saved "${name}" to BotBento favorites` : `Saved "${name}" on this device`);
      else toast(`Removed "${name}" from favorites`);
    });
  }

  function bindFavButtons(scope = app) {
    for (const btn of scope.querySelectorAll("[data-fav]")) {
      btn.onclick = (e) => {
        e.stopPropagation();
        const key = btn.dataset.fav;
        const name = btn.dataset.favName || key;
        toggleFav(key, name);
      };
    }
  }

  let connectNote = "";
  const face = (current, size) => current.avatarUrl
    ? `<img class="acct-avatar" width="${size}" height="${size}" src="${esc(current.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="acct-avatar" style="--size:${size}px" aria-hidden="true">${esc([...current.displayName][0].toUpperCase())}</span>`;

  // One press goes straight to BotBento, with no explainer in between.
  function connect(button) {
    const label = button.innerHTML;
    button.setAttribute("aria-busy", "true");
    button.textContent = "Connecting…";
    connectNote = "";
    const settled = accountAction(account, "connect", (message) => {
      connectNote = message;
      renderAccount();
    });
    // A blocked or embedded connection leaves this page in place.
    Promise.resolve(settled).finally(() => setTimeout(() => {
      if (!button.isConnected) return;
      button.removeAttribute("aria-busy");
      button.innerHTML = label;
    }, 2500));
  }

  function renderAccount() {
    const slot = $("#account-slot"), tile = $("#account-tile");
    if (!slot || !tile) return;
    const current = account.current();
    if (current) {
      connectNote = "";
      slot.innerHTML = `<button type="button" class="button soft account-btn" id="account-btn" aria-label="BotBento account, ${esc(current.displayName)}">${face(current, 26)}<span>${esc(current.displayName)}</span></button>`;
      tile.className = "account joined";
      tile.innerHTML = `${face(current, 52)}
        <h2>${esc(current.displayName)}</h2>
        <p>${current.canSync ? "Scores and favorites sync with BotBento." : "Signed in to BotBento on this browser."}</p>
        <div class="actions"><a class="button cream" href="https://app.botbento.com/" target="_blank" rel="noopener noreferrer">Open BotBento</a>
          <button type="button" class="button text" id="tile-account">Account</button></div>`;
      $("#account-btn").onclick = $("#tile-account").onclick = openAccountModal;
    } else {
      slot.innerHTML = '<button type="button" class="button cream" data-connect><span>Connect<span class="wide-only"> BotBento</span></span></button>';
      tile.className = "account";
      tile.innerHTML = `<img src="./favicon.svg" width="56" height="56" alt="">
        <h2>Take your scores with you</h2>
        <p role="status">${connectNote || "Connect BotBento and your best scores and favorites follow you to any device."}</p>
        <div class="actions"><button type="button" class="button ink" data-connect>${connectNote ? "Try again" : "Connect BotBento"}</button></div>`;
      for (const button of $$("[data-connect]")) {
        // Ask before the press lands, so the press itself is instant.
        button.onpointerenter = button.onfocus = () => void account.canConnect();
        button.onclick = () => connect(button);
      }
    }
  }

  function openAccountModal() {
    const current = account.current();
    if (!current) return;
    const autoOn = autoScoreEnabled(storage);
    modal(
      esc(current.displayName),
      `<div class="arena">
        <p class="eyeline">@${esc(current.handle)} · ${current.embedded ? "Auto-connected in BotBento" : current.canSync ? "Connected" : "Signed in on this browser"}</p>
        <div class="acct-stats">
          <div><b>${favorites.count()}</b><small>Favorites</small></div>
          <div><b>${current.bots.length}</b><small>Linked bots</small></div>
          <div><b>${current.hasScoreSeed ? "Synced" : "Local"}</b><small>Score ID</small></div>
        </div>
        <label class="toggle-row"><input type="checkbox" id="toggle-auto-score" ${autoOn ? "checked" : ""}> Automatically submit verified best scores</label>
        <div class="actions">
          <a class="button bright" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/projects">${action("folder", "My projects")}</a>
          <a class="button soft" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/?intent=studio">${action("sparkles", "Open Studio")}</a>
        </div>
        <div class="actions">
          <button type="button" class="button text" id="sign-out-btn">Sign out</button>
        </div>
      </div>`,
      "BotBento Account",
    );
    $("#toggle-auto-score").onchange = (e) => {
      const enabled = setAutoScore(storage, e.target.checked);
      toast(enabled ? "Automatic score saving enabled" : "Automatic score saving paused");
    };
    $("#sign-out-btn").onclick = () => {
      account.signOut();
      sheet.close();
      toast("Signed out · Local favorites stay on this device");
    };
  }

  function openChangelogModal(item, gameLog) {
    const repoUrl = item.repoVisibility === "private" ? null : item.repository || item.source || repo;
    const isPrivate = item.repoVisibility === "private";
    const repoName = repoLabel(repoUrl);
    modal(
      esc(item.title),
      `<div class="arena release-sheet">
        <div class="meta-pills">
          ${item.version ? `<span class="badge accent">v${esc(item.version)}</span>` : ""}
          ${item.status ? `<span class="badge">${esc(item.status)}</span>` : ""}
          ${item.releasedAt || gameLog?.updatedAt ? `<span class="badge">Updated ${day(item.releasedAt || gameLog.updatedAt)}</span>` : ""}
          ${repoName ? `<span class="badge">${isPrivate ? icon("lock", 12) + " Private repo" : icon("code", 12) + " " + esc(item.license || "MIT")}</span>` : ""}
        </div>
        <div class="changelog-body">${renderChangelogHtml(item, gameLog)}</div>
        <div class="actions">
          ${repoUrl ? `<a class="button soft" target="_blank" rel="noopener noreferrer" href="${esc(repoUrl)}" title="${esc(repoName || "GitHub")}">${action(isPrivate ? "lock" : "external", "View source")}</a>` : ""}
          ${isPrivate ? '<a class="button soft" href="./showcase-' + esc(item.id) + '.html">View project</a>' : '<button type="button" class="button soft" id="cl-studio">Add to Studio</button>'}
        </div>
        ${isPrivate ? '<p class="fine">The studio has shared artwork and updates. The source stays private.</p>' : ""}
      </div>`,
      "Updates & changelog",
    );
    if ($("#cl-studio")) $("#cl-studio").onclick = () =>
      handleSend(item.repository ? showcaseImportPayload(item) : gameImportPayload(item), "studio");
  }

  function openScreenshotsModal(item) {
    const slides = [{ url: item.cover, caption: item.coverAlt || item.title }, ...(item.gallery || [])];
    modal(
      esc(item.title),
      `<div class="arena">
        ${slides
          .map(
            (s) => `<figure class="shot-card">
              <img src="${esc(s.url)}" alt="${esc(s.caption)}" loading="lazy">
              <figcaption>${esc(s.caption)}</figcaption>
            </figure>`,
          )
          .join("")}
      </div>`,
      "Screenshots & artwork",
    );
  }

  function renderGameFilters() {
    const el = $("#game-filters");
    if (!el) return;
    const favCount = favorites.count("game:");
    const filters = [
      ["all", "All", collection.length],
      ...Object.entries(categories).map(([key, category]) => [key, category.label]),
      ["fav", "Favorites", favCount],
    ];
    el.innerHTML = filters.map(([key, label, count]) =>
      `<button type="button" class="pill${gameFilter === key ? " active" : ""}" data-gf="${key}" aria-pressed="${gameFilter === key}">${label}${count ? `<span>${count}</span>` : ""}</button>`,
    ).join("");
    for (const btn of el.querySelectorAll("[data-gf]")) {
      btn.onclick = () => {
        gameFilter = btn.dataset.gf;
        renderGameFilters();
        renderRail();
        el.querySelector(`[data-gf="${gameFilter}"]`).focus({ preventScroll: true });
      };
    }
  }

  function visibleGames() {
    if (categories[gameFilter]) return library.filter(categories[gameFilter].matches);
    return gameFilter === "fav" ? library.filter((g) => favorites.has("game:" + g.id)) : library;
  }

  function renderRail() {
    const rail = $("#game-rail");
    if (!rail) return;
    const visible = visibleGames();
    if (!visible.length) {
      rail.innerHTML = `<div class="empty-filter"><p>No favorites yet. Press the star on a game to keep it here.</p><button type="button" class="button soft" id="show-all-games">Show all games</button></div>`;
      $("#show-all-games").onclick = () => {
        gameFilter = "all";
        renderGameFilters();
        renderRail();
      };
      return;
    }
    const wide = bentoRows(visible.length);
    rail.innerHTML = visible
      .map((g, i) => {
        const score = best(storage, g, "standard");
        return `<div class="game${wide[i] ? " wide" : ""}">
          <a class="game-play" href="${esc(playLink(g))}">
            <img loading="lazy" alt="" src="./covers/card/${esc(g.id)}.webp" srcset="${coverSet(g.id)}" sizes="${wide[i] ? "(max-width:1000px) 96vw, 48vw" : "(max-width:1000px) 48vw, 24vw"}">
            <span class="game-name"><b>${esc(g.title)}</b><small>${esc(g.genre)}${score ? " · Best " + points(score) : ""}</small></span>
            <span class="go" aria-hidden="true">${icon("play", 18)}</span>
          </a>
          <div class="tools-row">
            <button type="button" class="tool" data-about="${esc(g.id)}" aria-label="About ${esc(g.title)}" title="About this game">${icon("info", 17)}</button>
            ${pin("game:" + g.id, g.title, favorites.has("game:" + g.id))}
          </div>
        </div>`;
      })
      .join("");
    for (const btn of rail.querySelectorAll("[data-about]")) {
      btn.onclick = () => {
        select(collection.find((g) => g.id === btn.dataset.about));
        $("#games").focus({ preventScroll: true });
        $("#games").scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
      };
    }
    bindFavButtons(rail);
  }

  const modelCards = [
    ...library.map((g) => ({
      key: "asset:" + g.id, name: g.assetName, from: g.title, href: g.id,
      art: `<img loading="lazy" alt="" width="1060" height="750" src="./covers/${esc(g.id)}-model.webp">`,
    })),
    ...[["iris", 8], ["iris-six", 6]].map(([id, n]) => ({
      key: "component:" + id, name: "Signal lens, " + n + " openings", from: "Breakwater", href: id, art: lens(n),
    })),
  ];

  function renderAssetFilters() {
    const el = $("#asset-filters");
    if (!el) return;
    const favCount = favorites.count("asset:") + favorites.count("component:");
    el.innerHTML = [["all", "All", modelCards.length], ["fav", "Favorites", favCount]].map(([key, label, count]) =>
      `<button type="button" class="pill${assetFilter === key ? " active" : ""}" data-af="${key}" aria-pressed="${assetFilter === key}">${label}${count ? `<span>${count}</span>` : ""}</button>`,
    ).join("");
    for (const btn of el.querySelectorAll("[data-af]")) {
      btn.onclick = () => {
        assetFilter = btn.dataset.af;
        renderAssetFilters();
        renderAssets();
        el.querySelector(`[data-af="${assetFilter}"]`).focus({ preventScroll: true });
      };
    }
  }

  function renderAssets() {
    const grid = $("#asset-grid");
    if (!grid) return;
    const visible = assetFilter === "fav" ? modelCards.filter((m) => favorites.has(m.key)) : modelCards;
    if (!visible.length) {
      grid.innerHTML = `<div class="empty-filter"><p>No favorite models yet. Press the star on a model to keep it here.</p><button type="button" class="button soft" id="show-all-assets">Show all models</button></div>`;
      $("#show-all-assets").onclick = () => {
        assetFilter = "all";
        renderAssetFilters();
        renderAssets();
      };
      return;
    }
    grid.innerHTML = visible.map((m) => assetCard(m, favorites.has(m.key))).join("");
    for (const el of grid.querySelectorAll("[data-model]")) {
      el.onclick = () => model(el.dataset.model, { account, favorites, onFav: toggleFav, onSend: handleSend });
    }
    bindFavButtons(grid);
  }

  function renderFeatured() {
    const section = $("#featured");
    const navLink = $("#nav-featured");
    if (!section) return;
    if (!releases.external.length) {
      section.hidden = true;
      if (navLink) navLink.hidden = true;
      return;
    }
    section.hidden = false;
    if (navLink) navLink.hidden = false;
    section.innerHTML = `
      <div class="section-head"><h2>In development</h2></div>
      ${releases.external
        .map((item) => {
          const isPrivate = item.repoVisibility === "private";
          const latest = item.changelog?.[0]?.sections?.[0]?.items?.[0] || item.recentCommits?.[0]?.summary || "";
          return `<article class="showcase" data-showcase="${esc(item.id)}">
            <button type="button" class="showcase-cover" data-shots="${esc(item.id)}" aria-label="View ${esc(item.title)} screenshots">
              <img src="${esc(item.cover)}" alt="${esc(item.coverAlt)}" loading="lazy">
              ${item.gallery?.length ? `<span>${icon("image", 15)} ${item.gallery.length + 1} pictures</span>` : ""}
            </button>
            <div class="showcase-body">
              <h3>${esc(item.title).replaceAll("-", "&#8209;")}${item.titleAr ? ` <span class="title-ar" lang="ar" dir="rtl">${esc(item.titleAr)}</span>` : ""}</h3>
              <p class="lead">${esc(item.tagline)}</p>
              <p>${esc(item.description)}</p>
              <small>${[item.genre, item.engine?.split(" · ")[0], "v" + item.version, item.releasedAt && "updated " + day(item.releasedAt)].filter(Boolean).map(esc).join(" · ")}</small>
              ${latest ? `<p class="latest"><b>New in this version</b> ${esc(latest)}</p>` : ""}
              <div class="actions">
                ${item.playUrl ? `<a class="button bright" target="_blank" rel="noopener noreferrer" href="${esc(item.playUrl)}">${action("play", "Play build")}</a>` : ""}
                <a class="button cream" href="./showcase-${esc(item.id)}.html">View project</a>
                <button type="button" class="button soft" data-changelog="${esc(item.id)}">Changelog</button>
                ${isPrivate ? "" : `<button type="button" class="button soft" data-sc-studio="${esc(item.id)}">Add to Studio</button>
                <button type="button" class="button soft" data-sc-project="${esc(item.id)}">Add to Project</button>
                <button type="button" class="button soft" data-sc-bot="${esc(item.id)}">Invite a bot</button>
                ${item.repository ? `<a class="button text" target="_blank" rel="noopener noreferrer" href="${esc(item.repository)}">${action("code", repoLabel(item.repository) || "Source")}</a>` : ""}`}
                ${item.project ? `<a class="button text" target="_blank" rel="noopener noreferrer" href="${esc(item.project)}">BotBento project</a>` : ""}
                <button type="button" class="tool" data-sc-share="${esc(item.id)}" aria-label="Share ${esc(item.title)}" title="Share">${icon("share", 17)}</button>
                ${pin("showcase:" + item.id, item.title, favorites.has("showcase:" + item.id))}
              </div>
            </div>
          </article>`;
        })
        .join("")}`;
    for (const item of releases.external) {
      for (const btn of section.querySelectorAll(`[data-changelog="${item.id}"]`)) {
        btn.onclick = () => openChangelogModal(item, null);
      }
      for (const btn of section.querySelectorAll(`[data-shots="${item.id}"]`)) {
        btn.onclick = () => openScreenshotsModal(item);
      }
      const shareBtn = section.querySelector(`[data-sc-share="${item.id}"]`);
      if (shareBtn) shareBtn.onclick = () => share("./showcase-" + item.id + ".html", item.title, item.tagline);
      const studioBtn = section.querySelector(`[data-sc-studio="${item.id}"]`);
      if (studioBtn) studioBtn.onclick = () => handleSend(showcaseImportPayload(item), "studio");
      const projBtn = section.querySelector(`[data-sc-project="${item.id}"]`);
      if (projBtn) projBtn.onclick = () => handleSend(showcaseImportPayload(item), "project");
      const botBtn = section.querySelector(`[data-sc-bot="${item.id}"]`);
      if (botBtn) botBtn.onclick = () => inviteBotModal({ ...item, isShowcase: true }, { account, mode: "recreate-edit" });
    }
    bindFavButtons(section);
  }

  // Fade the next picture in over the last one, once it is ready to draw.
  function showArt(g) {
    const art = $(".art");
    const next = new Image();
    next.alt = g.assetName + " in " + g.title;
    next.className = "vista";
    next.dataset.game = g.id;
    next.sizes = heroSizes;
    if (!art.childElementCount) next.fetchPriority = "high";
    const full = spotlights[g.id] ?? g.cover;
    next.srcset = coverSet(g.id, full);
    next.src = full;
    const place = () => {
      if (focus !== g) return;
      art.append(next);
      const old = [...art.children].slice(0, -1);
      if (reduced || !old.length) return old.forEach((img) => img.remove());
      next.animate({ opacity: [0, 1] }, { duration: 320, easing: "ease-out" }).finished.then(() => old.forEach((img) => img.remove()), () => {});
    };
    if (art.childElementCount) next.decode().then(place, place);
    else place();
  }

  function select(g) {
    const changed = focus !== g || !$(".vista");
    focus = g;
    if (changed) showArt(g);
    const saved = best(storage, g, "standard");
    const isFav = favorites.has("game:" + g.id);
    const log = releases.games?.[g.id];
    const cloneUrl = buildStudioImportUrl(gameImportPayload(g), { target: "clone" });
    const external = 'target="_blank" rel="noopener noreferrer"';
    $(".hero-text").innerHTML = `
      <p class="genre">${esc(g.genre)}${saved ? " · Your best " + points(saved) : ""}</p>
      <h1>${esc(g.title)}</h1><p>${esc(g.intro)}</p>
      <div class="actions">
        ${actionLink(playLink(g), "Play now", "play", "bright")}
        ${!hasMultiplayer(g) ? "" : '<button type="button" class="button glass" id="hero-multi">' + action("users", "Play together") + "</button>"}
        <button type="button" class="round glass${isFav ? " saved" : ""}" id="hero-fav" aria-pressed="${isFav}" aria-label="${isFav ? "Remove from favorites" : "Add to favorites"}" title="${isFav ? "Remove from favorites" : "Add to favorites"}">${icon(isFav ? "starFill" : "star", 20)}</button>
      </div>`;
    $("#hero-fav").onclick = () => toggleFav("game:" + g.id, g.title);
    if ($("#hero-multi")) $("#hero-multi").onclick = () => quickMultiplayerModal(g, { account });
    $("#about").innerHTML = `
      <div class="synopsis">
        <p>${esc(g.description)}</p>
        <small>By ${esc(g.creator)}${log?.updatedAt ? ", updated " + day(log.updatedAt) : ""}. Made with ${esc(g.models.join(" and "))}.</small>
      </div>
      <div class="actions">
        <button type="button" class="button soft" id="how">${action("help", "How to play")}</button>
        <button type="button" class="button soft" id="remix">${action("mix", "Remix")}</button>
        <details class="more"><summary class="button soft">${action("more", "More")}</summary>
          <div class="menu">
            ${!hasMultiplayer(g) ? "" : `<a href="${playLink(g)}${playLink(g).includes("?") ? "&" : "?"}arena=1">Bot Arena</a><button type="button" id="invite-bots">Invite a bot</button>`}
            <button type="button" id="hero-studio">Add to Studio</button>
            <a ${external} href="${esc(cloneUrl)}" id="clone-project">Clone to Project</a>
            <button type="button" id="game-updates">What’s new</button>
            <a ${external} href="${esc(g.project)}">Project in BotBento</a>
            <a ${external} href="${esc(g.source)}">Source on GitHub</a>
          </div>
        </details>
      </div>`;
    $("#remix").onclick = () => remix(g, {}, null, account);
    $("#hero-studio").onclick = () => handleSend(gameImportPayload(g), "studio");
    $("#how").onclick = () => showInstructions(g, account);
    $("#game-updates").onclick = () => openChangelogModal(g, log);
    if ($("#invite-bots")) $("#invite-bots").onclick = () => inviteBotModal(g, { account });
    const more = $(".more");
    $(".menu").onclick = () => { more.open = false; };
  }

  // Update stars where they are, so focus and pictures stay put.
  function refreshFavoritesUi() {
    renderGameFilters();
    renderAssetFilters();
    if (gameFilter === "fav") renderRail();
    if (assetFilter === "fav") renderAssets();
    for (const btn of app.querySelectorAll("[data-fav]")) {
      const isFav = favorites.has(btn.dataset.fav);
      btn.classList.toggle("saved", isFav);
      btn.setAttribute("aria-pressed", String(isFav));
      btn.setAttribute("aria-label", `${isFav ? "Remove" : "Save"} ${btn.dataset.favName} ${isFav ? "from" : "to"} favorites`);
      btn.title = isFav ? "Remove from favorites" : "Save to favorites";
      btn.innerHTML = icon(isFav ? "starFill" : "star", 17);
    }
    const heroFav = $("#hero-fav");
    if (heroFav) {
      const isFav = favorites.has("game:" + focus.id);
      heroFav.classList.toggle("saved", isFav);
      heroFav.setAttribute("aria-pressed", String(isFav));
      heroFav.setAttribute("aria-label", isFav ? "Remove from favorites" : "Add to favorites");
      heroFav.innerHTML = icon(isFav ? "starFill" : "star", 20);
    }
  }

  account.onFavorites((favs, connected) => {
    if (favorites.setAccount(connected ? favs : null)) refreshFavoritesUi();
  });
  account.listen(renderAccount);
  if (account.justConnected()) toast("Connected as " + account.current().displayName);

  renderGameFilters();
  renderRail();
  renderAssetFilters();
  renderAssets();
  select(focus);

  loadReleases().then((data) => {
    releases = data;
    renderFeatured();
    select(focus);
    // The page grew after the browser first looked for this section.
    if (location.hash === "#featured") $("#featured").scrollIntoView();
  });

  const turn = (amount) => select(library[(library.indexOf(focus) + amount + library.length) % library.length]);
  $("#previous").onclick = () => turn(-1);
  $("#next").onclick = () => turn(1);
  $("#party").onclick = () => inviteBotModal(focus.id === "lantern" ? featured : focus, { account });
  $("#make-remix").onclick = () => remix(focus, {}, null, account);
  $("#share").onclick = () => share("./", "BotBento Arcade", "Play " + collection.length + " 3D games and remix the models.");
  const closeMore = (event) => {
    const more = $(".more[open]");
    if (!more || (event.type === "keydown" ? event.key !== "Escape" : more.contains(event.target))) return;
    more.open = false;
    if (event.type === "keydown") more.querySelector("summary").focus();
  };
  document.addEventListener("pointerdown", closeMore, { signal: ctl.signal });
  document.addEventListener("keydown", closeMore, { signal: ctl.signal });
  function openHash() {
    const asset = location.hash.match(/^#asset-([a-z-]+)$/)?.[1];
    if (asset && (collection.some((g) => g.id === asset) || ["iris", "iris-six"].includes(asset))) {
      model(asset, { account, favorites, onFav: toggleFav, onSend: handleSend });
    }
    if (location.hash === "#models") requestAnimationFrame(() => $("#models")?.scrollIntoView());
    if (location.hash === "#featured") requestAnimationFrame(() => $("#featured")?.scrollIntoView());
  }
  window.addEventListener("hashchange", openHash, { signal: ctl.signal });
  openHash();
}

function lens(n) {
  const cuts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return '<circle cx="' + (50 + 34 * Math.cos(a)) + '" cy="' + (50 + 34 * Math.sin(a)) + '" r="' + (n === 8 ? 9 : 10.5) + '"/>';
  }).join("");
  return '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="var(--panel)"><circle cx="50" cy="50" r="17"/>' + cuts + "</g></svg>";
}

export function showInstructions(g, account = null) {
  const modelUrl = g.model ? new URL(g.model, document.baseURI).href : "";
  const guideHtml = `
    <details open>
      <summary>Quick tips · How to recreate &amp; edit this game</summary>
      <ol class="recreate-tips">
        <li><b>Inspect or download the 3D asset:</b> ${esc(g.assetName)}${modelUrl ? ` (<code>MIT</code> GLB)` : ""} is ready to reuse in Sculta, Three.js, or Blender.</li>
        <li><b>Invite BotBento bots to play or test:</b> Open <b>Bot Arena</b> for instant bot matches, Bot Feedback, and JSON Session Recording — or click <b>Invite Bots</b> to send this game directly to your BotBento bot.</li>
        <li><b>Swap environments &amp; characters fast:</b> Ask your bot to search <a href="https://app.botbento.com/assets" target="_blank" rel="noopener noreferrer">BotBento Asset Library</a> for golden-hour skies, characters, and bot personalities instead of starting from scratch.</li>
      </ol>
      <div class="actions">
        <button type="button" class="button soft" id="copy-recreate">${action("copy", "Copy recreate prompt")}</button>
        ${g.id !== "lantern" ? '<button type="button" class="button soft" id="guide-invite-bots">Invite Bots</button>' : ""}
      </div>
    </details>`;
  modal(
    esc(g.title),
    instructions(g) +
      guideHtml +
      '<div class="actions">' +
      actionLink(playLink(g), "Play now", "play", "bright") +
      '<button type="button" class="button soft" id="guide-studio">' +
      action("sparkles", "Add to Studio") +
      "</button>" +
      '<button type="button" class="button soft" id="share-game">' +
      action("share", "Share game") +
      "</button></div>",
    "How to play & quick tips",
  );
  $("#share-game").onclick = () => share(playLink(g), g.title, g.objective);
  $("#guide-studio").onclick = () => {
    const res = openInBotBento(gameImportPayload(g), { target: "studio", account });
    toast(res.mode === "embedded" ? "Studio import requested" : "Opening BotBento Studio…");
  };
  $("#copy-recreate").onclick = () => copy(buildBotInvitePrompt(g, { mode: "recreate-edit" }), "Recreate & edit prompt copied");
  if ($("#guide-invite-bots")) $("#guide-invite-bots").onclick = () => inviteBotModal(g, { account });
  if (g.id !== "lantern") offerFiles(g, { accent: g.accent, difficulty: "standard" });
}

async function model(id, ctx = {}) {
  const g = collection.find((row) => row.id === id);
  const src = g?.model ?? "./models/" + id + ".glb";
  const label = g?.assetName ?? "Signal lens · " + (id === "iris" ? 8 : 6) + " openings";
  const favKey = (g ? "asset:" : "component:") + id;
  const isFav = Boolean(ctx.favorites?.has?.(favKey));
  const payload = assetImportPayload(id, g, src, label);
  const send = (target) => {
    if (ctx.onSend) ctx.onSend(payload, target);
    else openInBotBento(payload, { target, account: ctx.account });
  };
  let viewer,
    disposed = false,
    spin = !reduced;
  modal(
    esc(label),
    `
    <div id="view"><canvas aria-label="3D preview of ${esc(label)}"></canvas>
      <span id="asset-status" role="status">Loading model…</span>
      <div class="viewbuttons">${iconBtn("replay", "Reset camera", "reset-view")}${iconBtn(spin ? "pause" : "play", spin ? "Pause rotation" : "Rotate model", "spin")}</div>
    </div>
    <p id="asset-instruction">Drag to turn. Pinch or scroll to zoom. <button type="button" id="save-view" class="button text" hidden>Save view as PNG</button></p>
    <p>${esc(g?.assetDescription ?? "A watertight, editable lens for the next beacon. Change the bore or hole pattern in the Sculta source.")}</p>
    <div class="actions">
      <button type="button" id="asset-studio" class="button bright">${action("sparkles", "Add to Studio")}</button>
      <button type="button" id="asset-project" class="button soft">${action("folder", "Add to Project")}</button>
      <a href="${esc(src)}" class="button soft" download>${action("download", "Save GLB")}</a>
      ${ctx.onFav ? `<button type="button" id="asset-fav" class="round soft${isFav ? " saved" : ""}" aria-pressed="${isFav}" aria-label="${isFav ? "Remove from favorites" : "Add to favorites"}">${icon(isFav ? "starFill" : "star", 18)}</button>` : ""}
      ${iconBtn("share", "Share this model", "share-model")}
    </div>
    <div class="actions">
      ${g ? '<button type="button" id="asset-remix" class="button text">' + action("mix", "Remix game") + "</button>" : '<a class="button text" download href="' + esc(src.replace(".glb", ".sculta")) + '">Sculta source</a><a class="button text" download href="' + esc(src.replace(".glb", ".stl")) + '">STL</a>'}
      <button type="button" class="button text" id="model-link">${action("copy", "Copy GLB link")}</button>
      ${g ? actionLink(g.source, "View project files", "external", "text", 'target="_blank" rel="noopener noreferrer"') : actionLink(playLink(collection[3]), "Play Breakwater", "play", "text")}
    </div>
    <details><summary>Use this model</summary><p>MIT license. Import the GLB directly into BotBento Studio, Blender, or Three.js, or copy its link for another bot.</p></details>
  `,
    "3D model",
    () => {
      disposed = true;
      viewer?.dispose();
      if (location.hash === "#asset-" + id) history.replaceState(null, "", "./#models");
    },
  );
  const canvas = $("#view canvas");
  $("#asset-studio").onclick = () => send("studio");
  $("#asset-project").onclick = () => send("project");
  if ($("#asset-fav") && ctx.onFav) {
    $("#asset-fav").onclick = (e) => {
      ctx.onFav(favKey, label);
      const nowSaved = Boolean(ctx.favorites?.has?.(favKey));
      e.currentTarget.classList.toggle("saved", nowSaved);
      e.currentTarget.setAttribute("aria-pressed", String(nowSaved));
      e.currentTarget.innerHTML = icon(nowSaved ? "starFill" : "star", 18);
    };
  }
  $("#share-model").onclick = () => share("./#asset-" + id, label, "Open this reusable 3D model in BotBento Arcade.");
  $("#model-link").onclick = () => copy(new URL(src, document.baseURI).href, "Model link copied");
  if (g) $("#asset-remix").onclick = () => remix(g, {}, null, ctx.account);
  $("#reset-view").onclick = () => viewer?.reset();
  $("#spin").onclick = (e) => {
    spin = !spin;
    viewer?.setSpin(spin);
    const b = e.currentTarget;
    b.title = spin ? "Pause rotation" : "Rotate model";
    b.setAttribute("aria-label", b.title);
    b.innerHTML = icon(spin ? "pause" : "play");
  };
  try {
    const { mountViewer } = await import("./viewer.js");
    if (disposed) return;
    viewer = await mountViewer(canvas, src, { reducedMotion: reduced });
    if (disposed) {
      viewer.dispose();
      return;
    }
    viewer.setSpin(spin);
    $("#save-view").hidden = false;
    $("#save-view").onclick = () => {
      const image = viewer.snapshot();
      if (!image) return toast("Try again when the model is visible");
      const save = document.createElement("a");
      save.download = id + "-view.png";
      save.href = image;
      save.click();
    };
    $("#asset-status").hidden = true;
  } catch {
    if (!disposed) {
      $("#asset-status").textContent = "3D preview unavailable. The GLB is ready to download.";
      $(".viewbuttons").hidden = true;
    }
  }
}

export function remix(g, initial = {}, chat = null, account = null) {
  if (g.id === "lantern") {
    location.assign(playLink(g) + "#create");
    return;
  }
  const selected = { accent: initial.accent || g.accent, difficulty: initial.difficulty || "standard" };
  const paints = [[g.accent, g.paint], ...choices.slice(0, 3)];
  const steps = [
    {
      title: "Which finish do you like?",
      key: "accent",
      options: paints.map(([colour, label]) => [colour, label, colour === g.accent ? "The original palette fits this world." : ""]),
    },
    {
      title: "How should it feel?",
      key: "difficulty",
      options: [
        ["standard", "Balanced", "A first run with room to improve."],
        ["relaxed", "Relaxed", "More room to learn the course."],
        ["expert", "Expert", "A tighter test of your timing."],
      ],
    },
  ];
  function choose(i) {
    if (i >= steps.length) {
      review();
      return;
    }
    const step = steps[i],
      isColour = step.key === "accent";
    modal(
      step.title,
      `
      <img class="remix-cover" src="${esc(g.cover)}" alt="${esc(g.title)} game scene">
      <div class="picks ${isColour ? "paints" : ""}">${step.options
        .map(
          ([value, name, note], ix) => `
        <button type="button" class="pick" data-value="${esc(value)}">${isColour ? '<span class="chip" style="background:' + esc(value) + '"></span>' : ""}
        <span><b>${esc(name)}</b>${ix === 0 ? "<em>Recommended</em>" : ""}${note ? "<small>" + esc(note) + "</small>" : ""}</span>${icon("next", 17)}</button>`,
        )
        .join("")}</div>
      <div class="actions between">${i ? '<button type="button" class="button text" id="go-back">' + action("back", "Back") + "</button>" : ""}
        <button type="button" class="button text" id="defaults">Choose for me ${icon("next", 16)}</button></div>
    `,
      "Remix " + esc(g.title) + " · " + (i + 1) + " of 2",
    );
    $$(".pick").forEach(
      (el) =>
        (el.onclick = () => {
          selected[step.key] = el.dataset.value;
          choose(i + 1);
        }),
    );
    if (i) $("#go-back").onclick = () => choose(i - 1);
    $("#defaults").onclick = () => {
      for (const next of steps.slice(i)) selected[next.key] = next.options[0][0];
      review();
    };
  }
  function review() {
    const path = playLink(g, selected);
    const name = paints.find(([v]) => v === selected.accent)?.[1] ?? selected.accent;
    const forkHref = buildStudioImportUrl(gameImportPayload(g), { target: "clone", edition: selected });
    const keep = chat?.canEdit
      ? '<button type="button" id="keep-edition" class="button soft">' + action("external", "Review in BotBento") + "</button>"
      : !chat && window.top === window
        ? '<a class="button soft" target="_blank" rel="noopener noreferrer" href="' + esc(forkHref) + '">' + action("folder", "Clone in BotBento") + "</a>"
        : "";
    modal(
      "Your edition is ready",
      `
      <div class="edition"><span class="chip" style="background:${esc(selected.accent)}"></span>${esc(name)} · ${pretty(selected.difficulty)}</div>
      <div class="actions">${actionLink(path, "Play my edition", "play", "bright")}
        <button type="button" id="share-edition" class="button soft">${action("share", "Share")}</button></div>
      <h3>Keep editing in BotBento</h3><p>${chat?.canEdit ? "Take your finish and difficulty into a private project with a bot. Your saved run stays here." : keep ? "Clone directly into a BotBento project or open in Studio with your chosen finish and difficulty." : "Copy your choices to use in a BotBento chat."}</p>
      <div class="actions">${keep}<button type="button" class="button soft" id="remix-studio">${action("sparkles", "Add to Studio")}</button><button type="button" class="button text" id="copy-choices">${action("copy", "Copy choices")}</button></div>
      <button type="button" class="button text" id="change-choices">${action("back", "Change choices")}</button>`,
      "Remix " + esc(g.title),
    );
    $("#share-edition").onclick = () => share(path, g.title, "Play my edition of " + g.title);
    $("#remix-studio").onclick = () => {
      const res = openInBotBento(gameImportPayload(g), { target: "studio", edition: selected, account });
      toast(res.mode === "embedded" ? "Studio import requested" : "Opening BotBento Studio…");
    };
    if ($("#keep-edition"))
      $("#keep-edition").onclick = () => {
        if (chat?.edition(editionCode(selected))) sheet.close();
        else toast("Return to the original chat or copy your choices.");
      };
    $("#copy-choices").onclick = () => copy(choicePrompt(g, selected, document.baseURI), "Choices copied");
    $("#change-choices").onclick = () => choose(0);
    if (!chat) offerFiles(g, { ...selected });
  }
  choose(0);
}
