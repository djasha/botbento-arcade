// Generate public/releases/catalog.json with automatic git changelogs for
// Arcade's built-in games plus sanitized external showcase releases.
// Runs locally without GitHub Actions. Private source code and local paths are never copied.
import { syncLibraryGames } from "./sync-library-games.mjs";
import { siteOrigin } from "../worker/site.js";
import { titles } from "../src/catalog.js";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
const ids = titles.map(game => game.id);
const RELEASES_DIR = resolve(root, "public/releases");
const EXTERNAL_DIR = resolve(root, "releases");
const CATALOG_PATH = resolve(RELEASES_DIR, "catalog.json");

const PRIVATE_PATTERNS = [
  /\/(?:Users|home)\/[^/\s]+\/|[a-z]:[\\/]+Users[\\/]|file:\/\/\//i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|https?:\/\/[^\s/:]+:[^/\s@]+@/i,
  /\b(?:password|api[_-]?key|client[_-]?secret|access[_-]?token|authorization)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']/i,
  /\b(?:sk-[A-Za-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
];

export function assertPublicSafe(label, text) {
  assert(typeof text === "string", `${label}: expected string`);
  assert(!PRIVATE_PATTERNS.some((re) => re.test(text)), `${label}: private content detected`);
}

function digest(bytes) {
  return { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function safeHttps(value, label, { optional = false } = {}) {
  if ((value === null || value === undefined || value === "") && optional) return null;
  assert(typeof value === "string", `${label}: expected HTTPS URL`);
  const parsed = new URL(value);
  assert(parsed.protocol === "https:" && !parsed.username && !parsed.password, `${label}: invalid HTTPS URL`);
  return parsed.href;
}

export function parseChangelog(markdown, maxVersions = 12) {
  const entries = [];
  let current = null;
  let section = "Changes";
  for (const rawLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trim();
    const heading = /^##\s+\[?([^\]\s]+)\]?\s*(?:[-–—]\s*(\d{4}-\d{2}-\d{2}))?/.exec(line);
    if (heading) {
      if (current) entries.push(current);
      if (entries.length >= maxVersions) {
        current = null;
        break;
      }
      current = {
        version: heading[1].slice(0, 40),
        date: heading[2] || "",
        sections: [],
      };
      section = "Changes";
      continue;
    }
    if (!current) continue;
    const sub = /^###\s+(.+)$/.exec(line);
    if (sub) {
      section = sub[1].trim().slice(0, 40);
      continue;
    }
    const bullet = /^[-*]\s+(.+)$/.exec(line);
    if (bullet) {
      const text = bullet[1]
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .trim()
        .slice(0, 280);
      if (!text) continue;
      let bucket = current.sections.find((s) => s.title === section);
      if (!bucket) {
        bucket = { title: section, items: [] };
        current.sections.push(bucket);
      }
      if (bucket.items.length < 16) bucket.items.push(text);
    }
  }
  if (current) entries.push(current);
  return entries.filter((entry) => entry.sections.length > 0);
}

function gitLogEntries(repoDir, paths = [], limit = 6) {
  try {
    const args = ["-C", repoDir, "log", "--no-merges", `-n`, String(limit), "--date=short", "--format=%h%x1f%ad%x1f%s"];
    if (paths.length) args.push("--", ...paths);
    const out = execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (!out) return [];
    return out
      .split("\n")
      .map((line) => line.split("\x1f"))
      .filter((parts) => parts.length === 3 && parts[0] && parts[2])
      .map(([sha, date, summary]) => ({
        sha: sha.slice(0, 12),
        date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
        summary: summary.replace(/\s+/g, " ").trim().slice(0, 160),
      }))
      .filter((item) => !PRIVATE_PATTERNS.some((re) => re.test(item.summary)));
  } catch {
    return [];
  }
}

function encodeWebp(sourcePath, outPath, maxWidth) {
  const ext = extname(sourcePath).toLowerCase();
  if (ext === ".webp") {
    return readFile(sourcePath).then(async (bytes) => {
      assertValidWebp(sourcePath, bytes);
      await writeFile(outPath, bytes);
      return bytes;
    });
  }
  try {
    execFileSync("cwebp", ["-quiet", "-q", "84", "-resize", String(maxWidth), "0", sourcePath, "-o", outPath], {
      stdio: ["ignore", "ignore", "pipe"],
    });
  } catch {
    execFileSync(
      "python3",
      [
        "-c",
        "import sys; from PIL import Image; im=Image.open(sys.argv[1]); w=int(sys.argv[3]); im.thumbnail((w,w), Image.Resampling.LANCZOS) if im.width>w else None; im.save(sys.argv[2], 'WEBP', quality=84, method=4)",
        sourcePath,
        outPath,
        String(maxWidth),
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
  }
  return readFile(outPath).then((bytes) => {
    assertValidWebp(outPath, bytes);
    return bytes;
  });
}

function assertValidWebp(label, bytes) {
  assert(
    bytes.length > 30 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP" &&
      bytes.readUInt32LE(4) + 8 === bytes.length,
    `${label}: invalid WebP image`,
  );
}

function safeId(value, label) {
  assert(typeof value === "string" && /^[a-z0-9][a-z0-9-]{1,31}$/.test(value), `${label}: invalid id`);
  return value;
}

function insideRepo(repoDir, relPath, label) {
  assert(typeof relPath === "string" && relPath.length > 0 && !relPath.startsWith("/") && !relPath.includes(".."), `${label}: unsafe path`);
  const full = resolve(repoDir, relPath);
  assert(full.startsWith(resolve(repoDir) + "/") || full === resolve(repoDir), `${label}: escapes repository`);
  assert(existsSync(full), `${label}: file not found (${relPath})`);
  return full;
}

export async function importExternalRepo(repoDir) {
  const absRepo = resolve(repoDir);
  const manifestPath = resolve(absRepo, "arcade-release.json");
  assert(existsSync(manifestPath), "Missing arcade-release.json in target repository");
  const raw = await readFile(manifestPath, "utf8");
  assertPublicSafe("arcade-release.json", raw);
  const spec = JSON.parse(raw);
  assert.equal(spec.schemaVersion, 1, "Unsupported arcade-release.json schemaVersion");

  const id = safeId(spec.id, "id");
  const visibility = spec.repoVisibility === "public" ? "public" : "private";
  // A private showcase exports the curated changelog and art only. The
  // raw JSON is public even when the page hides its repository button.
  const repository = visibility === "public" ? safeHttps(spec.repository, "repository", { optional: true }) : null;
  const project = safeHttps(spec.project, "project", { optional: true });
  const playUrl = safeHttps(spec.playUrl, "playUrl", { optional: true });
  if (visibility === "private" && playUrl) {
    assert(!playUrl.includes("workers.dev/"), "Refusing to publish private worker URL for a private repo");
  }

  await mkdir(RELEASES_DIR, { recursive: true });
  await mkdir(EXTERNAL_DIR, { recursive: true });

  const coverSrc = insideRepo(absRepo, spec.media?.cover, "media.cover");
  const coverFile = `${id}-cover.webp`;
  const coverBytes = await encodeWebp(coverSrc, resolve(RELEASES_DIR, coverFile), 1600);

  const gallery = [];
  for (const item of Array.isArray(spec.media?.gallery) ? spec.media.gallery.slice(0, 6) : []) {
    const slug = safeId(item.slug, "media.gallery[].slug");
    const src = insideRepo(absRepo, item.file, `media.gallery[${slug}]`);
    const file = `${id}-${slug}.webp`;
    const bytes = await encodeWebp(src, resolve(RELEASES_DIR, file), 1600);
    const caption = String(item.caption || "").trim().slice(0, 200);
    assertPublicSafe(`caption:${slug}`, caption);
    gallery.push({ url: `releases/${file}`, caption, ...digest(bytes) });
  }

  let changelog = [];
  if (spec.changelogFile) {
    const mdPath = insideRepo(absRepo, spec.changelogFile, "changelogFile");
    const md = await readFile(mdPath, "utf8");
    assertPublicSafe("CHANGELOG.md", md);
    changelog = parseChangelog(md);
  }

  const recentCommits = visibility === "public" ? gitLogEntries(absRepo, [], 8) : [];
  const record = {
    schemaVersion: 1,
    id,
    title: String(spec.title || "").trim().slice(0, 80),
    titleAr: spec.titleAr ? String(spec.titleAr).trim().slice(0, 80) : "",
    version: String(spec.version || "0.1.0").trim().slice(0, 40),
    releasedAt: /^\d{4}-\d{2}-\d{2}$/.test(spec.releasedAt || "") ? spec.releasedAt : recentCommits[0]?.date || "",
    status: String(spec.status || "Released").trim().slice(0, 40),
    genre: String(spec.genre || "Game").trim().slice(0, 40),
    accent: /^#[0-9a-f]{6}$/i.test(spec.accent || "") ? spec.accent : "#deff78",
    creator: String(spec.creator || "BotBento Studios").trim().slice(0, 80),
    tagline: String(spec.tagline || "").trim().slice(0, 180),
    description: String(spec.description || "").trim().slice(0, 600),
    engine: String(spec.engine || "").trim().slice(0, 100),
    platforms: (Array.isArray(spec.platforms) ? spec.platforms : []).map((p) => String(p).trim().slice(0, 40)).filter(Boolean).slice(0, 6),
    highlights: (Array.isArray(spec.highlights) ? spec.highlights : []).map((h) => String(h).trim().slice(0, 180)).filter(Boolean).slice(0, 8),
    repository,
    repoVisibility: visibility,
    license: String(spec.license || (visibility === "private" ? "UNLICENSED" : "MIT")).trim().slice(0, 40),
    project,
    playUrl,
    cover: { url: `releases/${coverFile}`, alt: String(spec.media?.coverAlt || spec.title || id).trim().slice(0, 220), ...digest(coverBytes) },
    gallery,
    changelog,
    recentCommits,
    syncedAt: new Date().toISOString().slice(0, 19) + "Z",
  };

  assert(record.title && record.tagline && record.description, "External release requires title, tagline, and description");
  const serialized = JSON.stringify(record, null, 2) + "\n";
  assertPublicSafe(`releases/${id}.json`, serialized);
  await writeFile(resolve(EXTERNAL_DIR, `${id}.json`), serialized);
  console.log(`Synced external release ${id} v${record.version} (${visibility} repo, ${coverBytes.length} B cover, ${gallery.length} gallery image(s), ${changelog.length} changelog version(s))`);
  return record;
}

export async function buildReleasesCatalog() {
  await mkdir(RELEASES_DIR, { recursive: true });
  let previous = null;
  if (existsSync(CATALOG_PATH)) {
    try {
      previous = JSON.parse(await readFile(CATALOG_PATH, "utf8"));
    } catch {
      previous = null;
    }
  }

  const arcadeGames = {};
  for (const id of ids) {
    const folder = id === "lantern" ? "src/lantern" : `src/games/${id}`;
    const commits = gitLogEntries(root, [folder], 6);
    const existing = previous?.games?.[id];
    const entries = commits.length ? commits : Array.isArray(existing?.commits) ? existing.commits : [];
    arcadeGames[id] = {
      id,
      updatedAt: entries[0]?.date || "",
      latestSha: entries[0]?.sha || "",
      commits: entries,
    };
  }

  const external = [];
  if (existsSync(EXTERNAL_DIR)) {
    const files = (await readdir(EXTERNAL_DIR)).filter((f) => /^[a-z0-9][a-z0-9-]*\.json$/.test(f)).sort();
    for (const file of files) {
      const text = await readFile(resolve(EXTERNAL_DIR, file), "utf8");
      assertPublicSafe(`releases/${file}`, text);
      const record = JSON.parse(text);
      for (const media of [record.cover, ...(record.gallery || [])].filter(Boolean)) {
        const assetName = String(media.url || "");
        assert(/^releases\/[a-z0-9-]{1,48}\.webp$/.test(assetName), `Invalid release media path: ${assetName}`);
        const bytes = await readFile(resolve(root, "public", assetName));
        assertValidWebp(assetName, bytes);
        const sum = digest(bytes);
        media.bytes = sum.bytes;
        media.sha256 = sum.sha256;
      }
      // Publish a local play link only when the separately packed build ships.
      if (record.id === "fursan" && existsSync(resolve(root, "public/fursan-play/index.html")))
        record.playUrl = siteOrigin + "/fursan-play/index.html";
      external.push(record);
    }
  }

  const latestExternalDate = external.map((e) => e.releasedAt || "").sort().at(-1) || "";
  const latestGameDate = Object.values(arcadeGames).map((g) => g.updatedAt || "").sort().at(-1) || "";
  const updatedAt = [latestExternalDate, latestGameDate].sort().at(-1) || "";

  const catalog = {
    schemaVersion: 1,
    updatedAt,
    arcadeRepository: "https://github.com/djasha/botbento-arcade",
    external,
    games: arcadeGames,
  };
  const serialized = JSON.stringify(catalog, null, 2) + "\n";
  assertPublicSafe("public/releases/catalog.json", serialized);
  await writeFile(CATALOG_PATH, serialized);
  return catalog;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const idx = process.argv.indexOf("--import");
  const run = async () => {
    if (idx !== -1 && process.argv[idx + 1]) {
      await importExternalRepo(process.argv[idx + 1]);
    }
    const extra = (process.env.ARCADE_EXTERNAL_REPOS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const dir of extra) await importExternalRepo(dir);
    const catalog = await buildReleasesCatalog();
    const counts = await syncLibraryGames({ refresh: true });
    console.log("Library:", counts.total, "assets including", counts.arcadeCount, "Arcade originals");
    console.log(
      `Built releases catalog: ${Object.keys(catalog.games).length} arcade games, ${catalog.external.length} external showcase(s)`,
    );
  };
  run().catch((error) => {
    console.error("Arcade releases:", error.message);
    process.exitCode = 1;
  });
}
