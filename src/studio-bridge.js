// Shared contract for 1-click "Add to Studio", "Add to Project", and "Clone"
// handoffs from BotBento Arcade (games, showcases, 3D models, Sculta lenses)
// into BotBento (app.botbento.com). Never forwards private source code or secrets.

import { APP_ORIGIN } from "./account.js";
import { collection, editionCode, forkLink, playLink } from "./catalog.js";

const VALID_TARGETS = new Set(["studio", "project", "clone"]);
const VALID_KINDS = new Set(["game", "showcase", "asset", "component", "project"]);
const ARCADE_BASE = "https://arcade.botbento.com/";

export const STUDIO_IMPORT_CONTRACT = {
  version: 1,
  postMessageType: "botbento.arcade.import.v1",
  queryIntent: "studio-import",
  targets: ["studio", "project", "clone"],
  kinds: ["game", "showcase", "asset", "component", "project"],
  allowedOrigin: APP_ORIGIN,
};

function safeHttps(value, base = ARCADE_BASE) {
  if (typeof value !== "string" || !value) return null;
  try {
    const resolved = new URL(value, base);
    if (resolved.protocol === "https:" && !resolved.username && !resolved.password) return resolved.href;
  } catch {}
  return null;
}

export function normalizeImportItem(raw, base = ARCADE_BASE) {
  const kind = VALID_KINDS.has(raw?.kind) ? raw.kind : null;
  const id = typeof raw?.id === "string" && /^[a-z0-9][a-z0-9-]{0,47}$/.test(raw.id) ? raw.id : null;
  const title = String(raw?.title || "").trim().slice(0, 80);
  if (!kind || !id || !title) throw new TypeError("Incomplete import item");
  const repoVisibility = raw.repoVisibility === "private" ? "private" : "public";
  return {
    kind,
    id,
    title,
    license: String(raw.license || (repoVisibility === "private" ? "UNLICENSED" : "MIT")).slice(0, 40),
    repoVisibility,
    assetUrl: repoVisibility === "private" ? null : safeHttps(raw.assetUrl, base),
    sourceUrl: safeHttps(raw.sourceUrl, base),
    coverUrl: safeHttps(raw.coverUrl, base),
    pageUrl: safeHttps(raw.pageUrl, base),
  };
}

export function buildStudioImportUrl(rawItem, { target = "studio", edition = null, base = ARCADE_BASE } = {}) {
  if (!VALID_TARGETS.has(target)) throw new TypeError("Unsupported destination");
  const item = normalizeImportItem(rawItem, base);
  if (target === "clone" && item.kind === "game") {
    const catalogGame = collection.find((g) => g.id === item.id);
    if (catalogGame) {
      return edition ? forkLink(catalogGame, edition) : catalogGame.project + "/fork";
    }
    if (item.id === "lantern") return APP_ORIGIN + "/projects/arcade-lantern/fork";
  }
  const params = new URLSearchParams({
    intent: STUDIO_IMPORT_CONTRACT.queryIntent,
    target,
    kind: item.kind,
    id: item.id,
    title: item.title,
    license: item.license,
    repoVisibility: item.repoVisibility,
  });
  if (item.assetUrl) params.set("assetUrl", item.assetUrl);
  if (item.sourceUrl) params.set("sourceUrl", item.sourceUrl);
  if (item.coverUrl) params.set("coverUrl", item.coverUrl);
  if (item.pageUrl) params.set("pageUrl", item.pageUrl);
  if (edition && item.kind === "game") {
    const game = collection.find(g => g.id === item.id);
    if (!game) throw new TypeError("Unknown game edition");
    const { accent, difficulty } = edition;
    params.set("edition", editionCode({ accent, difficulty }));
    params.set("pageUrl", new URL(playLink(game, { accent, difficulty }, true), ARCADE_BASE).href);
  }
  return APP_ORIGIN + "/?" + params.toString();
}

// Only pass choices, never an arbitrary instruction, room invite or repository.
// A draft carries no authority. The signed-in app resolves the destination.
export function buildBotDraftUrl(game, options = {}) {
  const draft = new URLSearchParams({
    kind: game.isShowcase ? "showcase" : "game",
    id: game.id,
    task: options.mode || "play-together",
  });
  if (!game.isShowcase) {
    if (options.bots?.length) draft.set("styles", options.bots.join(","));
    if (game.id === "sunspire" && options.environment) draft.set("environment", options.environment);
    if (options.record === true) draft.set("record", "1");
  }
  if (options.targetBot) draft.set("bot", options.targetBot);
  return APP_ORIGIN + "/?intent=bot-play#" + draft.toString();
}

export function buildChatInviteUrl({ gameId, title, inviteUrl, mode = "race" }) {
  const safeInvite = safeHttps(inviteUrl, ARCADE_BASE);
  if (!safeInvite) throw new TypeError("Invalid invite URL");
  const params = new URLSearchParams({
    intent: "arcade-invite",
    mode: mode === "watch" ? "watch" : "race",
    game: String(gameId || "").slice(0, 32),
    title: String(title || "BotBento Arcade").slice(0, 80),
    url: safeInvite,
  });
  return APP_ORIGIN + "/?" + params.toString();
}

export function openInBotBento(rawItem, { target = "studio", edition = null, account = null, base = ARCADE_BASE, win = globalThis.window } = {}) {
  const item = normalizeImportItem(rawItem, base);
  if (account?.embedded) {
    const sent = account.sendHostMessage({
      type: STUDIO_IMPORT_CONTRACT.postMessageType,
      target,
      item,
      ...(edition ? { edition } : {}),
    });
    if (sent) return { mode: "embedded", item };
  }
  const url = buildStudioImportUrl(item, { target, edition, base });
  win?.open?.(url, "_blank", "noopener,noreferrer");
  return { mode: "link", url, item };
}
