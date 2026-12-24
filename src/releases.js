// Live loader for ./releases/catalog.json so synced game updates, changelogs,
// and external showcase entries appear automatically without a hard reload.

export const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function safeMediaUrl(path) {
  return typeof path === "string" && /^releases\/[a-z0-9-]{1,48}\.webp$/.test(path) ? "./" + path : null;
}

export function safeHttpsUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {}
  return null;
}

export function repoLabel(url) {
  const safe = safeHttpsUrl(url);
  if (!safe) return "";
  try {
    const parsed = new URL(safe);
    if (parsed.hostname === "github.com") {
      return parsed.pathname.replace(/^\/|\/$/g, "").split("/").slice(0, 2).join("/");
    }
    return parsed.hostname;
  } catch {
    return "";
  }
}

export function sanitizeExternal(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(raw.id || "")) return null;
  const coverUrl = safeMediaUrl(raw.cover?.url);
  if (!coverUrl || !raw.title || !raw.description) return null;
  return {
    id: raw.id,
    title: String(raw.title).slice(0, 80),
    titleAr: raw.titleAr ? String(raw.titleAr).slice(0, 80) : "",
    version: String(raw.version || "0.1.0").slice(0, 40),
    releasedAt: /^\d{4}-\d{2}-\d{2}$/.test(raw.releasedAt || "") ? raw.releasedAt : "",
    status: String(raw.status || "Released").slice(0, 40),
    genre: String(raw.genre || "Game").slice(0, 40),
    accent: /^#[0-9a-f]{6}$/i.test(raw.accent || "") ? raw.accent : "#deff78",
    creator: String(raw.creator || "BotBento Studios").slice(0, 80),
    tagline: String(raw.tagline || "").slice(0, 180),
    description: String(raw.description || "").slice(0, 600),
    engine: String(raw.engine || "").slice(0, 100),
    platforms: Array.isArray(raw.platforms) ? raw.platforms.map((p) => String(p).slice(0, 40)).filter(Boolean).slice(0, 6) : [],
    highlights: Array.isArray(raw.highlights) ? raw.highlights.map((h) => String(h).slice(0, 180)).filter(Boolean).slice(0, 8) : [],
    repository: safeHttpsUrl(raw.repository),
    repoVisibility: raw.repoVisibility === "public" ? "public" : "private",
    license: String(raw.license || "UNLICENSED").slice(0, 40),
    project: safeHttpsUrl(raw.project),
    playUrl: safeHttpsUrl(raw.playUrl),
    cover: coverUrl,
    coverAlt: String(raw.cover?.alt || raw.title).slice(0, 220),
    gallery: (Array.isArray(raw.gallery) ? raw.gallery : [])
      .map((item) => ({ url: safeMediaUrl(item?.url), caption: String(item?.caption || "").slice(0, 200) }))
      .filter((item) => item.url)
      .slice(0, 6),
    changelog: (Array.isArray(raw.changelog) ? raw.changelog : [])
      .filter((entry) => entry && typeof entry.version === "string" && Array.isArray(entry.sections))
      .slice(0, 12)
      .map((entry) => ({
        version: String(entry.version).slice(0, 40),
        date: /^\d{4}-\d{2}-\d{2}$/.test(entry.date || "") ? entry.date : "",
        sections: entry.sections
          .filter((sec) => sec && typeof sec.title === "string" && Array.isArray(sec.items))
          .slice(0, 8)
          .map((sec) => ({
            title: String(sec.title).slice(0, 40),
            items: sec.items.map((item) => String(item).slice(0, 280)).filter(Boolean).slice(0, 16),
          })),
      })),
    recentCommits: (Array.isArray(raw.recentCommits) ? raw.recentCommits : [])
      .filter((c) => c && /^[0-9a-f]{4,12}$/i.test(c.sha || "") && typeof c.summary === "string")
      .slice(0, 8)
      .map((c) => ({
        sha: String(c.sha).slice(0, 12),
        date: /^\d{4}-\d{2}-\d{2}$/.test(c.date || "") ? c.date : "",
        summary: String(c.summary).slice(0, 160),
      })),
  };
}

export async function loadReleases(load = fetch) {
  try {
    const response = await load("./releases/catalog.json", {
      credentials: "omit",
      cache: "no-cache",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) return { updatedAt: "", external: [], games: {} };
    const data = await response.json();
    if (!data || data.schemaVersion !== 1) return { updatedAt: "", external: [], games: {} };
    const external = (Array.isArray(data.external) ? data.external : []).map(sanitizeExternal).filter(Boolean);
    const games = {};
    if (data.games && typeof data.games === "object") {
      for (const [id, entry] of Object.entries(data.games)) {
        if (!/^[a-z0-9-]+$/.test(id) || !entry || typeof entry !== "object") continue;
        const commits = (Array.isArray(entry.commits) ? entry.commits : [])
          .filter((c) => c && /^[0-9a-f]{4,12}$/i.test(c.sha || "") && typeof c.summary === "string")
          .slice(0, 8)
          .map((c) => ({
            sha: String(c.sha).slice(0, 12),
            date: /^\d{4}-\d{2}-\d{2}$/.test(c.date || "") ? c.date : "",
            summary: String(c.summary).slice(0, 160),
          }));
        games[id] = {
          id,
          updatedAt: /^\d{4}-\d{2}-\d{2}$/.test(entry.updatedAt || "") ? entry.updatedAt : commits[0]?.date || "",
          latestSha: /^[0-9a-f]{4,12}$/i.test(entry.latestSha || "") ? entry.latestSha : commits[0]?.sha || "",
          commits,
        };
      }
    }
    return {
      updatedAt: /^\d{4}-\d{2}-\d{2}$/.test(data.updatedAt || "") ? data.updatedAt : "",
      external,
      games,
    };
  } catch {
    return { updatedAt: "", external: [], games: {} };
  }
}

export function renderChangelogHtml(item, gameLog) {
  const parts = [];
  if (item.changelog?.length) {
    for (const release of item.changelog) {
      parts.push(`<section class="release-entry">
        <div class="release-head"><b>v${esc(release.version)}</b>${release.date ? `<time>${esc(release.date)}</time>` : ""}</div>
        ${release.sections
          .map(
            (sec) => `<h4>${esc(sec.title)}</h4><ul class="release-list">${sec.items.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>`,
          )
          .join("")}
      </section>`);
    }
  }
  const commits = gameLog?.commits?.length ? gameLog.commits : item.recentCommits || [];
  const days = new Map();
  for (const { date, summary } of commits) {
    // Cached and third-party catalogs may contain merge messages.
    const text = summary.trim();
    if (!text || /^Merge (?:remote-tracking branch|branch|pull request|tag)\b/i.test(text)) continue;
    if (!days.has(date)) days.set(date, new Set());
    days.get(date).add(text);
  }
  if (days.size) {
    parts.push(`<section class="release-entry">
      <div class="release-head"><b>What’s new</b></div>
      ${[...days].map(([date, notes]) => `<div class="release-day">
        ${date ? `<time>${esc(date)}</time>` : ""}
        <ul class="release-list">${[...notes].map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
      </div>`).join("")}
    </section>`);
  }
  if (!parts.length) parts.push("<p>No updates yet. New changes will appear here.</p>");
  return parts.join("");
}
