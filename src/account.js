// BotBento account sign-in and auto-connect bridge.
// - Inside app.botbento.com (iframe or BotBentoArcade/1 native WebView), listens
//   strictly for botbento.arcade.account.v1 from https://app.botbento.com.
// - Standalone, redirects to https://app.botbento.com/arcade/connect?returnTo=...
//   and strips any one-time #bb_connect=... fragment immediately on load.
// - Access tokens stay strictly in memory/sessionStorage (never localStorage).
// - When signed in with a server-issued scoreSeed (48-128 hex chars), derives a
//   deterministic 48-hex per-course key so verified scores follow the account.

import { validFavoriteKey } from "./favorites.js";

export const APP_ORIGIN = "https://app.botbento.com";
// Host navigation is always initiated by a click. An embedded guest stays
// in Arcade even if the host is too old to handle the request.
export const CONNECT_UNAVAILABLE =
  "Couldn’t reach BotBento. Your progress stays on this device.";
export const CONNECT_CONFIRM = "Confirm account connection in BotBento…";
const connecting = new WeakMap();
export function accountAction(account, action, notify, win = globalThis.window, signal) {
  if (signal?.aborted) return;
  if (account?.embedded) {
    const sent = account.sendHostMessage({ type: action === "chat"
      ? "botbento.arcade.open-chat.v1" : "botbento.arcade.connect.v1" });
    if (sent === false) notify?.(CONNECT_UNAVAILABLE);
    else if (action === "connect") notify?.(CONNECT_CONFIRM);
  } else if (action === "chat") win.open(APP_ORIGIN + "/", "_blank", "noopener,noreferrer");
  else {
    const go = () => win.location.assign(account?.signInHref?.() ?? APP_ORIGIN + "/arcade/connect");
    if (!account?.canConnect) return go();
    // Never leave the game for a BotBento that can't finish the connection.
    const pending = connecting.get(account);
    if (pending && !pending.signal?.aborted) return pending.task;
    const task = account.canConnect({interactive:true,signal}).then(ready => {
      // A guest may already have closed the prompt or started the match.
      if (signal?.aborted || account.isSignedIn?.()) return;
      if (ready) go();
      else notify?.(CONNECT_UNAVAILABLE);
    }).finally(() => {
      if (connecting.get(account)?.task === task) connecting.delete(account);
    });
    connecting.set(account, { task, signal });
    return task;
  }
}

export function connectLink(link, account, notify) {
  if (!link || !account) return;
  if (account.embedded) {
    link.removeAttribute("target");
    link.href = "#";
  }
  link.onpointerenter = link.onfocus = () => account.canConnect?.();
  link.onclick = event => {
    event.preventDefault();
    accountAction(account, "connect", notify);
  };
}

const PROFILE_KEY = "botbento.arcade.account.v1";
const SEED_KEY = "botbento.arcade.scoreSeed.v1";
const TOKEN_KEY = "botbento.arcade.sessionToken.v1";
const SESSION_KEY = "botbento.arcade.identity.v2";
const RESUME_KEY = "botbento.arcade.remember.v1";
const ARCADE_ORIGIN = "https://arcade.botbento.com";
const MAX_MESSAGE_BYTES = 8192;
const TRUSTED_RETURN_ORIGINS = new Set([
  "https://arcade.botbento.com",
  "https://djasha.github.io",
  "https://botbento.com",
  "https://app.botbento.com",
]);

function safeHttps(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) return parsed.href;
  } catch {}
  return null;
}

function sanitizeHandle(value) {
  if (typeof value !== "string") return null;
  const clean = value.trim().replace(/^@+/, "").slice(0, 48);
  return /^[a-zA-Z0-9._-]{1,48}$/.test(clean) ? clean : null;
}

function sanitizeBots(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((b) => b && typeof b === "object" && /^[a-zA-Z0-9._-]{1,64}$/.test(String(b.id || "")))
    .slice(0, 24)
    .map((b) => ({
      id: String(b.id),
      name: String(b.name || b.id).trim().slice(0, 60),
      role: b.role ? String(b.role).trim().slice(0, 80) : "",
    }));
}

function sanitizeProfile(raw) {
  if (!raw || typeof raw !== "object" || raw.connected === false) return null;
  const handle = sanitizeHandle(raw.handle);
  const displayName = String(raw.displayName || handle || "").trim().slice(0, 64);
  if (!displayName) return null;
  const avatarUrl = safeHttps(raw.avatarUrl);
  return {
    handle: handle || displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32) || "player",
    displayName,
    avatarUrl,
    bots: sanitizeBots(raw.bots),
    // Only a new, disclosed BotBento grant can request a public username.
    ...(raw.leaderboard === true && handle && /^[a-z][a-z0-9_]{2,29}$/.test(handle) && { leaderboard: true }),
    favorites: Array.isArray(raw.favorites) ? raw.favorites.filter(validFavoriteKey).slice(0, 200) : [],
    scoreSeed: typeof raw.scoreSeed === "string" && /^[a-f0-9]{48,128}$/i.test(raw.scoreSeed) ? raw.scoreSeed.toLowerCase() : null,
    accessToken:
      typeof raw.accessToken === "string" && /^[A-Za-z0-9._~+/-]{20,2048}=*$/.test(raw.accessToken)
        ? raw.accessToken
        : null,
  };
}

function decodeBase64Url(encoded) {
  if (typeof encoded !== "string" || !encoded || encoded.length > MAX_MESSAGE_BYTES) return null;
  const padded = encoded.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (encoded.length % 4)) % 4);
  try {
    const bytes = Uint8Array.from(atob(padded), ch => ch.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export async function deriveScopedScoreKey(scoreSeed, coursePath) {
  if (typeof scoreSeed !== "string" || !/^[a-f0-9]{48,128}$/i.test(scoreSeed)) return null;
  if (typeof coursePath !== "string" || !/^[a-z0-9]+\/[a-z0-9]+$/.test(coursePath)) return null;
  const payload = new TextEncoder().encode("botbento-account/" + scoreSeed.toLowerCase() + "/" + coursePath);
  const digest = await crypto.subtle.digest("SHA-256", payload);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 48);
}

export function signInUrl(returnHref) {
  let target = "https://arcade.botbento.com/";
  if (typeof returnHref === "string" && returnHref) {
    try {
      const parsed = new URL(returnHref);
      if (parsed.protocol === "https:" && TRUSTED_RETURN_ORIGINS.has(parsed.origin) && !parsed.username && !parsed.password) {
        parsed.hash = "";
        target = parsed.href;
      }
    } catch {}
  }
  return APP_ORIGIN + "/arcade/connect?returnTo=" + encodeURIComponent(target);
}

function safeSessionStore(win) {
  try {
    return win?.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function createAccount(storage, win, signal, { fetchImpl = globalThis.fetch } = {}) {
  const session = safeSessionStore(win);
  const listeners = new Set();
  let profile = null;
  let scoreSeed = null;
  let accessToken = null;
  let generation = 0;
  let favoritesHook = null;
  let favorites = [];
  let revision = 0;
  let refreshing = null;
  let writing = null;
  let welcomed = true;
  let checking = null, readyUntil = 0;

  const isNative = Boolean(
    win &&
      win.parent === win &&
      /\bBotBentoArcade\/1\b/.test(win.navigator?.userAgent || "") &&
      typeof win.ReactNativeWebView?.postMessage === "function",
  );
  const isIframe = Boolean(win && win.parent && win.parent !== win && TRUSTED_RETURN_ORIGINS.has(win.location?.origin || ""));
  const embedded = isNative || isIframe;
  const identityKey = embedded ? SESSION_KEY + ".host" : SESSION_KEY;
  const official = !embedded && win?.location?.origin === ARCADE_ORIGIN && win.parent === win;
  let remembered = false, restoring = null;
  function optedIn() {
    try { return official && storage?.getItem(RESUME_KEY) === "on"; } catch { return false; }
  }
  function remember(keep) {
    if (!official) return;
    try {
      if (keep) storage?.setItem(RESUME_KEY,"on");
      else storage?.removeItem(RESUME_KEY);
    } catch {}
    remembered = keep && optedIn();
  }

  function postToHost(payload) {
    if (!embedded || signal?.aborted) return false;
    try {
      if (isNative) {
        win.ReactNativeWebView.postMessage(JSON.stringify(payload));
        return true;
      }
      win.parent.postMessage(payload, APP_ORIGIN);
      return true;
    } catch {
      return false;
    }
  }

  function snapshot() {
    if (!profile) return null;
    return {
      handle: profile.handle,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      bots: profile.bots.map((b) => ({ ...b })),
      embedded,
      canSync: Boolean(embedded || accessToken),
      hasScoreSeed: Boolean(scoreSeed),
    };
  }

  function notify() {
    const current = snapshot();
    for (const cb of listeners) {
      try {
        cb(current);
      } catch {}
    }
  }

  function saveSession() {
    if (!profile) return;
    try {
      session?.removeItem(identityKey);
      if (remembered) return;
      session?.setItem(identityKey, JSON.stringify({ ...profile, scoreSeed, accessToken, favorites }));
    } catch {}
  }

  function publishFavorites() {
    favoritesHook?.(favorites.slice(), Boolean(profile));
  }

  function apply(raw, { persist = true } = {}) {
    if (!raw || raw.connected === false) {
      profile = null;
      scoreSeed = null;
      accessToken = null;
      generation++;
      writing = null;
      revision++;
      favorites = [];
      try { session?.removeItem(identityKey); } catch {}
      publishFavorites();
      notify();
      return false;
    }
    const clean = sanitizeProfile(raw);
    if (!clean) return false;
    const previous = profile;
    const next = {
      handle: clean.handle,
      ...(clean.leaderboard && { leaderboard: true }),
      displayName: clean.displayName,
      avatarUrl: clean.avatarUrl,
      bots: clean.bots,
    };
    // A favorites-only host update must not reset score identity or restart a live lobby.
    const changed = scoreSeed !== clean.scoreSeed || accessToken !== clean.accessToken ||
      JSON.stringify(previous) !== JSON.stringify(next);
    profile = next;
    if (changed) {
      generation++;
      writing = null;
    }
    revision++;
    scoreSeed = clean.scoreSeed;
    accessToken = clean.accessToken;
    favorites = clean.favorites;
    if (persist) saveSession();
    publishFavorites();
    if (changed) notify();
    return true;
  }

  // Old independent keys can describe different people in different tabs.
  for (const key of [PROFILE_KEY, SEED_KEY]) {
    try { storage?.removeItem(key); } catch {}
  }
  try { session?.removeItem(TOKEN_KEY); } catch {}
  if (embedded) {
    try { session?.removeItem(identityKey); } catch {}
  } else if (!optedIn()) {
    try {
      const saved = session?.getItem(SESSION_KEY);
      if (saved) apply(JSON.parse(saved), { persist: false });
    } catch {}
  }

  // Consume optional standalone #bb_connect=<base64url> handoff once and scrub URL immediately.
  if (win?.location?.hash && win.location.hash.startsWith("#bb_connect=")) {
    const encoded = win.location.hash.slice("#bb_connect=".length);
    try {
      const cleanUrl = win.location.pathname + win.location.search;
      win.history?.replaceState?.(null, "", cleanUrl || "./");
    } catch {}
    const decoded = decodeBase64Url(encoded);
    if (!embedded && decoded && TRUSTED_RETURN_ORIGINS.has(win.location.origin)) {
      try {
        const grant = JSON.parse(decoded);
        if (sanitizeProfile(grant)) {
          remember(grant.remembered === true && Boolean(grant.accessToken));
          welcomed = !apply(grant);
        }
      } catch {}
    }
  }

  if (embedded && win?.addEventListener) {
    const onMessage = (event) => {
      let data = event.data;
      if (isNative) {
        if (typeof data !== "string" || data.length > MAX_MESSAGE_BYTES || (event.source && event.source !== win)) return;
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      } else if (event.source !== win.parent || event.origin !== APP_ORIGIN) {
        return;
      }
      if (data?.type !== "botbento.arcade.account.v1") return;
      apply(data);
    };
    win.addEventListener("message", onMessage, { signal });
    win.addEventListener("pageshow", (event) => {
      if (!event.persisted) return;
      // A restored frame must receive a fresh account from its current host.
      apply(null);
      postToHost({ type: "botbento.arcade.ready.v1" });
    }, { signal });
    if (isNative) win.document?.addEventListener?.("message", onMessage, { signal });
    postToHost({ type: "botbento.arcade.ready.v1" });
  }
  function requestOptions(method) {
    return {
      method,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      headers: {
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        Authorization: "Bearer " + accessToken,
      },
    };
  }

  // Pull the full set on return to Arcade. The redirect can only fit part of the list.
  async function refreshStars() {
    if (!accessToken || signal?.aborted || win.document?.hidden || refreshing === revision || writing ||
      typeof fetchImpl !== "function") return;
    const start = revision;
    refreshing = start;
    try {
      const response = await fetchImpl(APP_ORIGIN + "/api/arcade/state", { ...requestOptions("GET"), signal });
      if (signal?.aborted || start !== revision) return;
      if (response.status === 401) return apply(null);
      if (!response.ok) return;
      const data = await response.json();
      if (signal?.aborted || start !== revision || !Array.isArray(data?.favorites)) return;
      favorites = data.favorites.filter(validFavoriteKey).slice(0, 200);
      saveSession();
      publishFavorites();
    } catch {
      // A transient network error must not clear the tab's account.
    } finally {
      if (refreshing === start) refreshing = null;
    }
  }

  // Persist only the choice. The app verifies a host-only cookie against the
  // active login and original expiring grant before returning any profile.
  function restore() {
    if (restoring || writing || !optedIn() || signal?.aborted || typeof fetchImpl !== "function") return restoring;
    const start = revision;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    const cancel = () => ctl.abort();
    signal?.addEventListener("abort", cancel, {once:true});
    restoring = (async () => {
      try {
        const res = await fetchImpl(APP_ORIGIN + "/api/arcade/browser-session", {
          method:"POST", credentials:"include", cache:"no-store", redirect:"error",
          referrerPolicy:"no-referrer", signal:ctl.signal,
        });
        if (!res.ok) return res.status >= 500 || res.status === 408 ? "retry" : "unavailable";
        const grant = await res.json();
        if (ctl.signal.aborted || start !== revision || !optedIn()) return;
        if (grant?.connected === false) {
          remember(false);
          apply(null);
          return "expired";
        } else if (grant?.remembered === true && grant.connected === true && grant.accessToken && grant.scoreSeed) {
          remembered = true;
          apply(grant);
        }
      } catch {
        // Preserve the existing grant through a temporary outage.
        return "retry";
      } finally {
        signal?.removeEventListener("abort",cancel);
        clearTimeout(timer);
      }
    })().finally(() => { restoring = null; });
    return restoring;
  }
  // Preflight never sends a session. Only a token challenge can open sign-in.
  // Distinguish a lost connection from a refusal so an explicit click can
  // recover an interrupted hover without retrying a throttle or a denial.
  function probe() {
    if (checking) return checking;
    const wait = new AbortController();
    const timer = setTimeout(() => wait.abort(), 4000);
    const cancel = () => wait.abort();
    signal?.addEventListener("abort", cancel, {once:true});
    checking = (async () => {
      try {
        const { status } = await fetchImpl(APP_ORIGIN + "/api/arcade/state", {
          credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: wait.signal,
        });
        if (wait.signal.aborted) return null;
        if (status !== 401) return false;
        readyUntil = Date.now() + 30000;
        return true;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
      }
    })().finally(() => { checking = null; });
    return checking;
  }

  async function canConnect({interactive=false, signal:press} = {}) {
    const cancelled = () => signal?.aborted || press?.aborted;
    if (cancelled()) return false;
    if (embedded || profile) return true;
    // A transient failure to read an existing grant is not an invitation
    // to grant access again. Only a confirmed expiry can start a new login.
    if (optedIn()) {
      let result = await restore();
      if (result === "retry" && interactive && !cancelled() && optedIn() && !profile) {
        result = await restore();
      }
      if (cancelled()) return false;
      if (profile) return true;
      if (result !== "expired") return false;
    }
    if (readyUntil > Date.now()) return true;
    const inherited = Boolean(checking);
    let ready = await probe();
    if (ready === null && inherited && interactive && !cancelled() && !profile) ready = await probe();
    return !cancelled() && ready === true;
  }

  if (!embedded && win?.addEventListener) {
    const onReturn = () => {
      if (win.document?.hidden) return;
      if (optedIn()) return restore();
      if (remembered) { remembered = false; return apply(null); }
      return refreshStars();
    };
    if (official) win.addEventListener("storage", event => {
      if (event.key === RESUME_KEY || event.key === null) void onReturn();
    }, {signal});
    win.addEventListener("pageshow", (event) => {
      // A cached page can outlive a sign-out or a subsequent login in the same tab.
      if (optedIn() || remembered) {
        if (event.persisted || !profile) void onReturn();
        return;
      }
      if (event.persisted && session) {
        try {
          apply(JSON.parse(session.getItem(identityKey) || "null"), { persist: false });
        } catch {
          apply(null);
        }
      }
      void refreshStars();
    }, { signal });
    win.addEventListener("focus", onReturn, { signal });
    win.document?.addEventListener?.("visibilitychange", onReturn, { signal });
    if (optedIn() && !profile) void restore();
    else if (win.document?.readyState === "complete" && !remembered) void refreshStars();
  }


  return {
    get embedded() {
      return embedded;
    },
    isSignedIn: () => Boolean(profile),
    current: snapshot,
    identityVersion: () => generation,
    label: () => (profile ? "@" + profile.handle : null),
    leaderboardHandle: () => (profile?.leaderboard && scoreSeed ? profile.handle : null),
    bots: () => (profile ? profile.bots.map((b) => ({ ...b })) : []),
    publishPresence(message) {
      if (!profile || message?.type!=="botbento.arcade.presence.v1" || message.game!=="blockzero") return false;
      const {type,game,state,roomId,map,mode,visibility,open,humanCount,maxPlayers}=message;
      if (!["playing","idle","lobby"].includes(state) || message.hasPasscode ||
          (visibility!==null && !["open","public"].includes(visibility)) ||
          (roomId && (!open || state!=="playing" || !visibility))) return false;
      return postToHost({type,game,state,roomId,map,mode,visibility,open,humanCount,maxPlayers});
    },
    signInHref: () => signInUrl(win?.location?.href),
    canConnect,
    // True once, on the page load that finished a connection.
    justConnected() {
      const fresh = !welcomed;
      welcomed = true;
      return fresh;
    },
    onFavorites(cb) {
      favoritesHook = typeof cb === "function" ? cb : null;
      if (profile) publishFavorites();
    },
    listen(cb) {
      listeners.add(cb);
      cb(snapshot());
      return () => listeners.delete(cb);
    },
    async scopedScoreKey(coursePath) {
      if (!profile || !scoreSeed) return null;
      return deriveScopedScoreKey(scoreSeed, coursePath);
    },
    signOut() {
      const tokenToRevoke = accessToken;
      if (remembered || optedIn()) remember(false);
      apply({ connected: false });
      postToHost({ type: "botbento.arcade.signout.v1" });
      if (tokenToRevoke && typeof fetchImpl === "function") {
        fetchImpl(APP_ORIGIN + "/api/arcade/token", {
          method: "DELETE",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          keepalive: true,
          headers: { Authorization: "Bearer " + tokenToRevoke },
        }).catch(() => {});
      }
    },
    async syncFavorite(key, saved) {
      if (!profile || !validFavoriteKey(key) || signal?.aborted) return { synced: false };
      const version = generation;
      revision++;
      favorites = favorites.filter((entry) => entry !== key);
      if (saved) favorites = [key, ...favorites].slice(0, 200);
      saveSession();
      if (embedded) {
        return { synced: postToHost({ type: "botbento.arcade.favorite.v1", key, saved: Boolean(saved) }) };
      }
      if (!accessToken || typeof fetchImpl !== "function") return { synced: false };
      // Keep the UI optimistic but submit the user's edits in tap order.
      const write = async () => {
        if (version !== generation || signal?.aborted) return false;
        try {
          const res = await fetchImpl(APP_ORIGIN + "/api/arcade/favorites", {
            ...requestOptions("POST"),
            keepalive: true,
            body: JSON.stringify({ key, saved: Boolean(saved) }),
          });
          if (version !== generation || signal?.aborted) return false;
          if (res.status === 401) apply(null);
          return res.ok;
        } catch {
          return false;
        }
      };
      const pending = writing = writing ? writing.then(write) : write();
      const synced = await pending;
      if (writing === pending) writing = null;
      return { synced };
    },
    async syncScore({ gameId, difficulty, score, rank, boardName }) {
      const rounded = Math.floor(score);
      if (!profile || !Number.isFinite(score) || rounded < 1 || rounded > 100_000_000) return { synced: false };
      const scoreBody = {
        gameId: String(gameId),
        difficulty: String(difficulty),
        score: rounded,
        rank: Number.isInteger(rank) && rank >= 1 && rank <= 50 ? rank : null,
        boardName: boardName ? String(boardName).slice(0, 60) : null,
      };
      if (postToHost({ type: "botbento.arcade.score.v1", ...scoreBody })) return { synced: true };
      if (!accessToken || typeof fetchImpl !== "function") return { synced: false };
      const version = generation;
      try {
        const res = await fetchImpl(APP_ORIGIN + "/api/arcade/scores", {
          ...requestOptions("POST"),
          body: JSON.stringify(scoreBody),
        });
        if (version !== generation || signal?.aborted) return { synced: false };
        if (res.status === 401) apply(null);
        return { synced: res.ok };
      } catch {
        return { synced: false };
      }
    },
    sendHostMessage(payload) {
      return postToHost(payload);
    },
  };
}
