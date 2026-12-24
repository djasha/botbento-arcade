import { titles as collection, featured, pretty, points, playLink, choicePrompt, best, repo, editionCode } from "./catalog.js";
import { app, sheet, icon, iconBtn, brand, action, modal, instructions, reduced, share, copy, toast, $, $$, store } from "./ui.js";
import { categories, hasMultiplayer } from "./gallery-filters.js";
import { offerFiles } from "./exports.js";
import { inviteBotModal, quickMultiplayerModal, buildBotInvitePrompt } from "./arena-panel.js";
import { createAccount, connectLink } from "./account.js";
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
const actionLink = (url, what, glyph, classes = "soft", extra = "") =>
  '<a class="button ' + classes + '" href="' + esc(url) + '"' + (extra ? " " + extra : "") + ">" + action(glyph, what) + "</a>";

function assetCard(src, name, subtitle, key, href, isFav) {
  return `<div class="assetwrap" data-asset-key="${esc(key)}">
    <button type="button" class="assetcard" data-model="${esc(href)}">
      <div class="assetimg"><img loading="lazy" alt="" src="${esc(src)}">${icon("box", 22)}</div>
      <b>${esc(name)}</b><small>${esc(subtitle)}</small>
    </button>
    <button type="button" class="fav-pin${isFav ? " saved" : ""}" data-fav="${esc(key)}" aria-pressed="${isFav}" aria-label="${isFav ? "Remove " : "Save "}${esc(name)} to favorites">${icon(isFav ? "starFill" : "star", 16)}</button>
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
    <header>${brand}
      <nav aria-label="Arcade">
        <a href="#games">Games</a>
        <a href="#featured" id="nav-featured" hidden>Featured</a>
        <a href="#models">Models</a>
        <a class="nav-source" href="${repo}" target="_blank" rel="noopener noreferrer">Source ${icon("external", 15)}</a>
      </nav>
      <div class="header-actions">
        <div id="account-slot"></div>
        <button type="button" class="button soft share-page" id="share" aria-label="Share Arcade">${action("share", "Share")}</button>
      </div>
    </header>
    <section id="games" aria-label="Featured game" tabindex="-1">
      <div class="hero">
        <img class="vista" fetchpriority="high" alt="" src="${spotlights[focus.id] ?? focus.cover}">
        <div class="spotlight">Spotlight</div>
        <div class="hero-text" aria-live="polite"></div>
        <div class="hero-nav"><span class="position"></span>${iconBtn("back", "Previous game", "previous")}${iconBtn("next", "Next game", "next")}</div>
      </div>
      <div class="library-head"><h2>Game library</h2><span class="sync-hint" id="fav-status"></span></div>
      <div class="filterbar" aria-label="Filter games">
        <div class="chip-row" id="game-filters"></div>
      </div>
      <div class="rail" id="game-rail" aria-label="Choose a game"></div>
    </section>
    <div id="about"></div>
    <section id="featured" hidden aria-label="Flagship projects and live updates"></section>
    <section id="models">
      <div class="sectionhead">
        <div>
          <div class="kicker">Asset library</div>
          <h2>Take a closer look</h2>
          <div class="chip-row" id="asset-filters"></div>
        </div>
        <p>Rotate a model, favorite it, download the GLB, or send it straight into BotBento Studio and Projects.</p>
      </div>
      <div class="assetgrid" id="asset-grid"></div>
      <div class="native">
        <div>
          <div class="kicker">From Breakwater</div>
          <h3>Signal lenses</h3>
          <p>Compare two cuts of the same Sculta model. Each fits the same light and opens in Studio in one click.</p>
        </div>
        <div class="lenses">${[8, 6]
          .map((n) => '<button type="button" class="lens" data-model="' + (n === 8 ? "iris" : "iris-six") + '">' + lens(n) + "<span>" + n + " openings</span></button>")
          .join("")}</div>
      </div>
    </section>
    <section class="files">
      <div>
        <h3>Build, clone and remix any game</h3>
        <p>Explore ${collection.length} games, invite friends to play, or start a project in BotBento Studio with a game or 3D asset.</p>
      </div>
      <div class="actions">
        ${actionLink(repo, "Browse source", "external", "bright", 'target="_blank" rel="noopener noreferrer"')}
        ${actionLink(releasesURL, "Changelog feed", "history", "soft", 'target="_blank" rel="noopener noreferrer"')}
        ${actionLink(assetURL, "For bots", "external", "soft", 'target="_blank" rel="noopener noreferrer"')}
        ${actionLink(llmsURL, "LLMs guide", "external", "soft", 'target="_blank" rel="noopener noreferrer"')}
      </div>
    </section>
    <footer>
      ${brand}
      <div class="actions">
        <a href="https://app.botbento.com/projects" target="_blank" rel="noopener noreferrer">BotBento projects ${icon("external", 16)}</a>
        <a href="https://app.botbento.com/assets" target="_blank" rel="noopener noreferrer">Asset library ${icon("external", 16)}</a>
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

  function renderAccount() {
    const slot = $("#account-slot");
    if (!slot) return;
    const current = account.current();
    if (!current) {
      slot.innerHTML = `<button type="button" class="button soft account-btn" id="sign-in-btn">${action("user", "Sign in")}</button>`;
      $("#sign-in-btn").onclick = openSignInModal;
    } else {
      const avatar = current.avatarUrl
        ? `<img class="acct-avatar" src="${esc(current.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
        : icon("user", 16);
      slot.innerHTML = `<button type="button" class="button soft account-btn signed-in" id="account-btn" title="BotBento account @${esc(current.handle)}">${avatar}<span>@${esc(current.handle)}</span></button>`;
      $("#account-btn").onclick = openAccountModal;
    }
    const hint = $("#fav-status");
    if (hint) {
      hint.textContent = current
        ? current.canSync
          ? `Connected as @${current.handle} · Scores & favorites sync`
          : `Signed in as @${current.handle}`
        : "";
    }
  }

  function openSignInModal() {
    const href = account.signInHref();
    modal(
      "Sign in with BotBento",
      `<div class="arena">
        <p>Connect your BotBento account to automatically link your Arcade progress:</p>
        <ul class="recreate-tips">
          <li><b>Save scores automatically</b> under your BotBento account across browsers and devices.</li>
          <li><b>Sync favorites</b> across games, featured releases, and 3D models.</li>
          <li><b>Invite multiplayer friends &amp; your own bots</b> directly from any game card.</li>
          <li><b>One-click clone &amp; add</b> games and assets straight into Studio and Projects.</li>
        </ul>
        <div class="actions">
          <a class="button bright" href="${esc(href)}" id="continue-botbento">${action("user", "Continue with BotBento")}</a>
          <button type="button" class="button soft" id="stay-guest">Keep playing as guest</button>
        </div>
        <p class="fine">Connect only when you’re ready. As a guest, best scores and favorites stay saved on this device.</p>
      </div>`,
      "BotBento Account",
    );
    connectLink($("#continue-botbento"), account, toast);
    $("#stay-guest").onclick = () => sheet.close();
  }

  function openAccountModal() {
    const current = account.current();
    if (!current) return openSignInModal();
    const autoOn = autoScoreEnabled(storage);
    modal(
      esc(current.displayName),
      `<div class="arena">
        <p class="eyeline"><i></i>@${esc(current.handle)} · ${current.embedded ? "Auto-connected in BotBento" : current.canSync ? "Connected" : "Signed in on this browser"}</p>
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
          ${item.releasedAt || gameLog?.updatedAt ? `<span class="badge">Updated ${esc(item.releasedAt || gameLog.updatedAt)}</span>` : ""}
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
      ["all", "All games", collection.length],
      ...Object.entries(categories).map(([key, category]) => [key, category.label]),
      ["fav", "Favorites", favCount],
    ];
    el.innerHTML = filters.map(([key, label, count]) => {
      const glyph = key === "fav" ? icon("star", 15) : key === "multiplayer" ? icon("users", 15) : "";
      return `<button type="button" class="pill${gameFilter === key ? " active" : ""}" data-gf="${key}" aria-pressed="${gameFilter === key}">${glyph}${label}${count == null ? "" : `<span>${count}</span>`}</button>`;
    }).join("");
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
    if (categories[gameFilter]) return collection.filter(categories[gameFilter].matches);
    return gameFilter === "fav" ? collection.filter((g) => favorites.has("game:" + g.id)) : collection;
  }

  function renderRail() {
    const rail = $("#game-rail");
    if (!rail) return;
    const visible = visibleGames();
    $(".hero").hidden = $("#about").hidden = !visible.length;
    $(".hero-nav").hidden = visible.length < 2;
    if (visible.length && !visible.includes(focus)) select(visible[0]);
    updatePosition(visible);
    if (!visible.length) {
      rail.innerHTML = `<div class="empty-filter"><p>No favorite games yet. Click the star on any game to pin it here.</p><button type="button" class="button soft" id="show-all-games">Show all games</button></div>`;
      $("#show-all-games").onclick = () => {
        gameFilter = "all";
        renderGameFilters();
        renderRail();
      };
      return;
    }
    rail.innerHTML = visible
      .map((g) => {
        const isFav = favorites.has("game:" + g.id);
        return `<div class="railwrap">
          <button type="button" class="railitem" aria-label="Feature ${esc(g.title)}" aria-pressed="${g.id === focus.id}" data-world="${esc(g.id)}">
            <img loading="lazy" src="${esc(g.cover)}" alt=""><div><b>${esc(g.title)}</b><small>${esc(g.genre)}</small></div>
          </button>
          <a class="quick-play" href="${esc(playLink(g))}" aria-label="Quick play ${esc(g.title)}" title="Quick play">${icon("play", 16)}</a>
          <button type="button" class="fav-pin rail-fav${isFav ? " saved" : ""}" data-fav="game:${esc(g.id)}" data-fav-name="${esc(g.title)}" aria-pressed="${isFav}" aria-label="${isFav ? "Remove " : "Save "}${esc(g.title)} to favorites">${icon(isFav ? "starFill" : "star", 14)}</button>
        </div>`;
      })
      .join("");
    for (const btn of rail.querySelectorAll(".railitem")) {
      btn.onclick = () => {
        const picked = collection.find((g) => g.id === btn.dataset.world);
        if (!picked) return;
        select(picked);
        const hero = $(".hero");
        const bounds = hero.getBoundingClientRect();
        if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
          $("#games").focus({ preventScroll: true });
          hero.scrollIntoView({ block: "start" });
        }
      };
    }
    bindFavButtons(rail);
  }

  function renderAssetFilters() {
    const el = $("#asset-filters");
    if (!el) return;
    const favCount = favorites.count("asset:") + favorites.count("component:");
    el.innerHTML = `
      <button type="button" class="pill${assetFilter === "all" ? " active" : ""}" data-af="all">All models (${collection.length + 2})</button>
      <button type="button" class="pill${assetFilter === "fav" ? " active" : ""}" data-af="fav">${icon("starFill", 13)} Favorites (${favCount})</button>`;
    for (const btn of el.querySelectorAll("[data-af]")) {
      btn.onclick = () => {
        assetFilter = btn.dataset.af;
        renderAssetFilters();
        renderAssets();
      };
    }
  }

  function renderAssets() {
    const grid = $("#asset-grid");
    if (!grid) return;
    const visible = assetFilter === "fav" ? collection.filter((g) => favorites.has("asset:" + g.id)) : collection;
    let lensCount = 0;
    for (const button of $$(".native [data-model]")) {
      button.hidden = assetFilter === "fav" && !favorites.has("component:" + button.dataset.model);
      if (!button.hidden) lensCount++;
    }
    $(".native").hidden = !lensCount;
    grid.hidden = !visible.length && lensCount > 0;
    if (!visible.length) {
      grid.innerHTML = `<div class="empty-filter"><p>No favorite 3D models yet. Star any model to save it for Studio or your next project.</p><button type="button" class="button soft" id="show-all-assets">Show all models</button></div>`;
      $("#show-all-assets").onclick = () => {
        assetFilter = "all";
        renderAssetFilters();
        renderAssets();
      };
      return;
    }
    grid.innerHTML = visible
      .map((g) => assetCard("./covers/" + g.id + "-model.webp", g.assetName, g.title + " · View in 3D", "asset:" + g.id, g.id, favorites.has("asset:" + g.id)))
      .join("");
    for (const el of grid.querySelectorAll("[data-model]")) {
      el.onclick = () => model(el.dataset.model, { account, favorites, onFav: toggleFav, onSend: handleSend });
    }
    for (const btn of grid.querySelectorAll("[data-fav]")) {
      const id = btn.dataset.fav.split(":")[1];
      const g = collection.find((x) => x.id === id);
      if (g) btn.dataset.favName = g.assetName;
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
      <div class="sectionhead">
        <div>
          <div class="kicker">Flagship studio projects · Live updates</div>
          <h2>In active development</h2>
        </div>
        <p>Explore the latest builds through screenshots and notes from the people making them.</p>
      </div>
      <div class="showcase-list">
        ${releases.external
          .map((item) => {
            const isFav = favorites.has("showcase:" + item.id);
            const isPrivate = item.repoVisibility === "private";
            const repoName = repoLabel(item.repository);
            const latestNote = item.changelog?.[0]?.sections?.[0]?.items?.[0] || item.recentCommits?.[0]?.summary || "";
            return `<article class="showcase-card" data-showcase="${esc(item.id)}" style="--tone:${esc(item.accent)}">
              <div class="showcase-media">
                <button type="button" class="showcase-cover-btn" data-shots="${esc(item.id)}" aria-label="View ${esc(item.title)} screenshots">
                  <img src="${esc(item.cover)}" alt="${esc(item.coverAlt)}" loading="lazy">
                </button>
                ${item.gallery?.[0] ? `<button type="button" class="showcase-thumb" data-shots="${esc(item.id)}" aria-label="Open screenshots"><img src="${esc(item.gallery[0].url)}" alt="${esc(item.gallery[0].caption)}" loading="lazy"><span>${icon("image", 13)} ${item.gallery.length + 1} views</span></button>` : ""}
              </div>
              <div class="showcase-body">
                <div class="showcase-top">
                  <div class="meta-pills">
                    <span class="badge accent">v${esc(item.version)}</span>
                    <span class="badge">${esc(item.status)}</span>
                    <span class="badge">${esc(item.genre)}</span>
                    ${item.releasedAt ? `<span class="badge">Updated ${esc(item.releasedAt)}</span>` : ""}
                  </div>
                  <button type="button" class="fav-inline${isFav ? " saved" : ""}" data-fav="showcase:${esc(item.id)}" data-fav-name="${esc(item.title)}" aria-pressed="${isFav}">${icon(isFav ? "starFill" : "star", 16)}<span>${isFav ? "Favorited" : "Favorite"}</span></button>
                </div>
                <h3>${esc(item.title)}${item.titleAr ? ` <span class="title-ar" dir="rtl">${esc(item.titleAr)}</span>` : ""}</h3>
                <p class="showcase-tagline">${esc(item.tagline)}</p>
                <p>${esc(item.description)}</p>
                ${item.engine ? `<small class="showcase-meta">${esc(item.engine)}${item.platforms.length ? " · " + esc(item.platforms.join(", ")) : ""}</small>` : ""}
                ${latestNote ? `<div class="latest-note"><span class="kicker">Latest in v${esc(item.version)}</span><p>${esc(latestNote)}</p></div>` : ""}
                <div class="actions">
                  ${item.playUrl ? `<a class="button bright" target="_blank" rel="noopener noreferrer" href="${esc(item.playUrl)}">${action("play", "Play build")}</a>` : ""}
                  <button type="button" class="button ${item.playUrl ? "soft" : "bright"}" data-changelog="${esc(item.id)}">${action("history", "Changelog & updates")}</button>
                  <button type="button" class="button soft" data-shots="${esc(item.id)}">${action("image", "Screenshots")}</button>
                  <a class="button soft" href="./showcase-${esc(item.id)}.html">View project</a>
                  <button type="button" class="button soft" data-sc-share="${esc(item.id)}">${action("share", "Share")}</button>
                  ${isPrivate ? "" : `<button type="button" class="button soft" data-sc-studio="${esc(item.id)}">${action("sparkles", "Add to Studio")}</button>
                  <button type="button" class="button soft" data-sc-project="${esc(item.id)}">${action("folder", "Add to Project")}</button>
                  <button type="button" class="button soft" data-sc-bot="${esc(item.id)}">${action("users", "Invite Bots")}</button>`}
                </div>
                <div class="actions showcase-links">
                  ${item.repository && !isPrivate ? `<a class="button text" target="_blank" rel="noopener noreferrer" href="${esc(item.repository)}">${action(isPrivate ? "lock" : "code", (repoName || "GitHub repo") + (isPrivate ? " · Private" : ""))}</a>` : ""}
                  ${item.project ? `<a class="button text" target="_blank" rel="noopener noreferrer" href="${esc(item.project)}">BotBento project ${icon("external", 15)}</a>` : ""}
                </div>
              </div>
            </article>`;
          })
          .join("")}
      </div>`;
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

  function updatePosition(games) {
    const index = games.indexOf(focus);
    $(".position").textContent = index < 0 ? "" : String(index + 1).padStart(2, "0") + " / " + String(games.length).padStart(2, "0");
  }

  function select(g) {
    focus = g;
    updatePosition(visibleGames());
    const img = $(".vista");
    img.src = spotlights[g.id] ?? g.cover;
    img.alt = g.assetName + " in " + g.title;
    const saved = best(storage, g, "standard");
    const isFav = favorites.has("game:" + g.id);
    const log = releases.games?.[g.id];
    const cloneUrl = buildStudioImportUrl(gameImportPayload(g), { target: "clone" });
    document.documentElement.style.setProperty("--tone", g.accent);
    $(".hero-text").innerHTML = `
      <div class="eyeline">${esc(g.genre)}${hasMultiplayer(g) ? `<span>${icon("users", 15)} Multiplayer</span>` : ""}${saved ? "<span>Best " + points(saved) + "</span>" : ""}</div>
      <h1>${esc(g.title)}</h1><p>${esc(g.intro)}</p>
      <div class="actions">
        ${actionLink(playLink(g), "Play now", "play", "bright")}
        ${!hasMultiplayer(g) ? "" : '<button type="button" class="button glass" id="hero-multi">' + action("users", "Play together") + "</button>"}
        <button type="button" class="button glass" id="remix">${action("mix", "Remix")}</button>
        <button type="button" class="button glass" id="hero-studio">${action("sparkles", "Add to Studio")}</button>
        <button type="button" class="round glass hero-fav${isFav ? " saved" : ""}" id="hero-fav" aria-pressed="${isFav}" aria-label="${isFav ? "Remove from favorites" : "Add to favorites"}" title="${isFav ? "Favorited" : "Add to favorites"}">${icon(isFav ? "starFill" : "star", 20)}</button>
      </div>`;
    $("#remix").onclick = () => remix(g, {}, null, account);
    $("#hero-studio").onclick = () => handleSend(gameImportPayload(g), "studio");
    $("#hero-fav").onclick = () => toggleFav("game:" + g.id, g.title);
    if ($("#hero-multi")) $("#hero-multi").onclick = () => quickMultiplayerModal(g, { account });
    $$(".railitem").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.world === g.id)));
    $("#about").innerHTML = `
      <div class="synopsis">
        <div class="kicker">Inside ${esc(g.title)}</div>
        <p>${esc(g.description)}</p>
        <small>By ${esc(g.creator)}${log?.updatedAt ? " · Updated " + esc(log.updatedAt) : ""} · ${esc(g.models.join(" + "))}</small>
      </div>
      <div class="facts">
        <button type="button" class="button soft" id="how">${action("help", "How to play &amp; tips")}</button>
        ${!hasMultiplayer(g) ? "" : '<a class="button soft" href="' + playLink(g) + (playLink(g).includes("?") ? "&" : "?") + 'arena=1">Bot Arena</a><button type="button" class="button soft" id="invite-bots">Invite Bots</button>'}
        <button type="button" class="button soft" id="game-updates">${action("history", "Updates")}</button>
        <a class="button soft" target="_blank" rel="noopener noreferrer" href="${esc(cloneUrl)}" id="clone-project">${action("folder", "Clone to Project")}</a>
        <a class="button text" target="_blank" rel="noopener noreferrer" href="${esc(g.source)}">GitHub ${icon("external", 16)}</a>
        <a class="button text" target="_blank" rel="noopener noreferrer" href="${esc(g.project)}">Project in BotBento ${icon("external", 16)}</a>
      </div>`;
    $("#how").onclick = () => showInstructions(g, account);
    $("#game-updates").onclick = () => openChangelogModal(g, log);
    if ($("#invite-bots")) $("#invite-bots").onclick = () => inviteBotModal(g, { account });
  }

  function refreshFavoritesUi() {
    renderGameFilters();
    renderRail();
    renderAssetFilters();
    renderAssets();
    renderFeatured();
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

  renderGameFilters();
  renderRail();
  renderAssetFilters();
  renderAssets();
  select(focus);

  loadReleases().then((data) => {
    releases = data;
    renderFeatured();
    select(focus);
  });

  const turn = (amount) => {
    const games = visibleGames();
    if (games.length) select(games[(games.indexOf(focus) + amount + games.length) % games.length]);
  };
  $("#previous").onclick = () => turn(-1);
  $("#next").onclick = () => turn(1);
  $("#share").onclick = () => share("./", "BotBento Arcade", "Play " + collection.length + " 3D games and remix the models.");
  for (const el of $$(".native [data-model]")) {
    el.onclick = () => model(el.dataset.model, { account, favorites, onFav: toggleFav, onSend: handleSend });
  }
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
  return '<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9b568"/><g fill="#232428"><circle cx="50" cy="50" r="17"/>' + cuts + "</g></svg>";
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
