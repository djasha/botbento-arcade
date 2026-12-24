// The public feed and friend lists behind the home page.
// The feed repeats what the leaderboards already publish: generated names and
// checked scores. A friend list is private to people who opened each other's
// invite. Nobody types a name here, so there is nothing to moderate or leak.
import { alias, playerId } from "./board.js";

// Requests between our own objects. The edge never forwards a visitor here.
export const inside = "https://arcade.internal";
const minute = 60000;
const levels = ["standard", "relaxed", "expert"];
export const MAX_FRIENDS = 30, MAX_PLAYS = 12;

// ---- Public feed ----

/** What the feed needs from one leaderboard. Times are rounded to the minute. */
export function digest(db) {
  const row = r => ({ name: alias(r.player), score: r.score, at: Math.floor(r.recorded / minute) * minute });
  const [top] = db.exec("SELECT player,score,recorded FROM runs ORDER BY score DESC,recorded,player LIMIT 1");
  const recent = [...db.exec("SELECT player,score,recorded FROM runs ORDER BY recorded DESC,player LIMIT 6")];
  const [{ n }] = db.exec("SELECT count(*) AS n FROM runs");
  return { top: top ? row(top) : null, recent: recent.map(row), players: n };
}

/** Join the leaderboards. read(game, level) returns a digest, or null when it can't. */
export async function collectFeed(games, read, now = Date.now()) {
  const courses = games.flatMap(game => (game === "lantern" ? ["standard"] : levels).map(level => ({ game, level })));
  const found = await Promise.all(courses.map(async course => ({ ...course, ...(await read(course.game, course.level).catch(() => null)) })));
  const recent = [], tops = {};
  for (const { game, level, top, recent: runs, players } of found) {
    if (!top) continue;
    for (const run of runs) recent.push({ game, level, ...run, first: run.name === top.name && run.score === top.score });
    if (level === "standard") tops[game] = { ...top, players };
  }
  recent.sort((a, b) => b.at - a.at || b.score - a.score);
  return { at: now, recent: recent.slice(0, 24), tops };
}

// ---- Friends ----

const isId = v => typeof v === "string" && /^[a-f0-9]{32}$/.test(v);
const code = /^([a-f0-9]{32})([a-f0-9]{16})$/;
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2, "0")).join("");
const count = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

export function validPlay(p, games) {
  return Boolean(p) && typeof p === "object" && games.has(p.game) && levels.includes(p.level) &&
    count(p.score, 1e8) && count(p.seconds, 6 * 3600);
}

/** One player's side of every friendship, kept in that player's own object. */
export function friendList(db, self, now = Date.now) {
  db.exec("CREATE TABLE IF NOT EXISTS me(id INTEGER PRIMARY KEY, secret TEXT NOT NULL, card TEXT NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS friends(id TEXT PRIMARY KEY, since INTEGER NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS moved(id TEXT PRIMARY KEY)");
  const load = () => {
    const [row] = db.exec("SELECT secret,card FROM me WHERE id=1");
    return row ? { secret: row.secret, card: JSON.parse(row.card) } : null;
  };
  const store = me => db.exec("INSERT OR REPLACE INTO me VALUES(1,?,?)", me.secret, JSON.stringify(me.card));
  const has = id => [...db.exec("SELECT 1 AS n FROM friends WHERE id=?", id)].length > 0;
  const ids = () => [...db.exec("SELECT id FROM friends ORDER BY since,id")].map(r => r.id);
  const link = id => {
    if (id === self) return "self";
    if (has(id)) return "ok";
    if (ids().length >= MAX_FRIENDS) return "full";
    db.exec("INSERT INTO friends VALUES(?,?)", id, now());
    return "ok";
  };
  return {
    ids, link,
    unlink: id => { db.exec("DELETE FROM friends WHERE id=?", id); },
    /** Their side is missing. Wait a minute, as they may still be accepting. */
    lapse: id => { db.exec("DELETE FROM friends WHERE id=? AND since<=?", id, now() - minute); },
    /** Sharing starts with the first invite made or accepted. */
    invite(renew = false) {
      const me = load() ?? { secret: token(), card: { plays: [], best: {}, seconds: {} } };
      if (renew) me.secret = token();
      store(me);
      return self + me.secret;
    },
    code: () => { const me = load(); return me && self + me.secret; },
    accept(secret, from) { return load()?.secret === secret ? link(from) : "gone"; },
    /** Only someone on the list can read the card. */
    card(viewer) {
      const me = has(viewer) && load();
      return me ? { id: self, name: alias(self), ...me.card } : null;
    },
    play({ game, level, score, seconds }) {
      const me = load();
      if (!me) return false;
      const { card } = me;
      card.plays = [{ game, level, score, at: Math.floor(now() / minute) * minute }, ...card.plays].slice(0, MAX_PLAYS);
      if (score > (card.best[game] ?? 0)) card.best[game] = score;
      card.seconds[game] = Math.min(1e9, (card.seconds[game] ?? 0) + seconds);
      store(me);
      return true;
    },
    forget() { for (const table of ["me", "friends", "moved"]) db.exec("DELETE FROM " + table); },
    /** A friend moved to another list. One step, so the friendship is never missing in between. */
    swap(from, to) {
      if (has(from)) {
        db.exec("INSERT OR IGNORE INTO friends SELECT ?,since FROM friends WHERE id=?", to, from);
        db.exec("DELETE FROM friends WHERE id=?", from);
      }
      return has(to) ? "ok" : "gone";
    },
    own: () => load()?.card ?? null,
    /** Add another list's games to this one, once. */
    merge(from, card) {
      const me = load();
      if (!me || !card || [...db.exec("SELECT 1 AS n FROM moved WHERE id=?", from)].length) return;
      db.exec("INSERT INTO moved VALUES(?)", from);
      me.card.plays = [...me.card.plays, ...card.plays].sort((a, b) => b.at - a.at).slice(0, MAX_PLAYS);
      for (const [game, score] of Object.entries(card.best)) me.card.best[game] = Math.max(score, me.card.best[game] ?? 0);
      for (const [game, seconds] of Object.entries(card.seconds)) me.card.seconds[game] = Math.min(1e9, seconds + (me.card.seconds[game] ?? 0));
      store(me);
    },
  };
}

/** Runs inside a player's object. */
export function friendCall(list, { op, id, from, secret, play, renew, card }) {
  switch (op) {
    case "self": return { code: list.code(), ids: list.ids() };
    case "invite": return { code: list.invite(renew === true) };
    case "accept": return { result: list.accept(secret, id) };
    case "link": list.invite(); return { result: list.link(id) };
    case "unlink": list.unlink(id); return {};
    case "lapse": list.lapse(id); return {};
    case "card": return { card: list.card(id) };
    case "play": return { saved: list.play(play) };
    case "forget": list.forget(); return {};
    case "swap": return { result: list.swap(from, id) };
    case "own": return { card: list.own() };
    case "merge": list.merge(from, card); return {};
  }
  return null;
}

/** Runs at the edge. call(id, message) reaches one player's object. */
export async function friendRequest(data, call, games) {
  const me = (await playerId(data?.key, "friends"))?.slice(0, 32);
  if (!me) return { status: 400, error: "Invalid player" };
  const page = async extra => {
    const { code: mine, ids } = await call(me, { op: "self" });
    const friends = await Promise.all(ids.map(async id => {
      const found = await call(id, { op: "card", id: me }).catch(() => undefined);
      // They removed us. Drop our side too.
      if (found?.card === null) await call(me, { op: "lapse", id });
      return found?.card;
    }));
    return { name: alias(me), code: mine, friends: friends.filter(Boolean), ...extra };
  };
  switch (data.op) {
    case "read": return page();
    case "invite": await call(me, { op: "invite", renew: data.renew === true }); return page();
    case "play":
      if (!validPlay(data.play, games)) return { status: 422, error: "Invalid run" };
      return call(me, { op: "play", play: data.play });
    case "add": {
      const [, id, secret] = code.exec(typeof data.code === "string" ? data.code : "") ?? [];
      if (!id) return { status: 422, error: "This invite link is incomplete." };
      if (id === me) return { status: 409, error: "This is your own invite. Send it to a friend." };
      const theirs = await call(id, { op: "accept", id: me, secret });
      if (theirs.result === "gone") return { status: 404, error: "This invite no longer works. Ask for a new one." };
      if (theirs.result !== "ok") return { status: 409, error: "Your friend’s list is full." };
      const mine = await call(me, { op: "link", id });
      if (mine.result !== "ok") {
        await call(id, { op: "unlink", id: me });
        return { status: 409, error: "Your friends list is full. Remove someone first." };
      }
      return page({ added: alias(id) });
    }
    case "remove":
      if (!isId(data.id)) return { status: 422, error: "Unknown friend" };
      if ((await call(me, { op: "self" })).ids.includes(data.id))
        await Promise.all([call(me, { op: "unlink", id: data.id }), call(data.id, { op: "unlink", id: me })]);
      return page();
    // Friends made before connecting an account join the account's list. Every
    // step can run again, so a call that fails halfway loses nobody.
    case "move": {
      const old = (await playerId(data.from, "friends"))?.slice(0, 32);
      if (!old || old === me) return { status: 422, error: "Invalid player" };
      const [here, there] = await Promise.all([call(me, { op: "self" }), call(old, { op: "self" })]);
      const moving = there.ids.filter(id => id !== me), full = { status: 409, error: "That is too many friends for one list. Remove someone first." };
      if (new Set([...here.ids, ...moving]).size > MAX_FRIENDS) return full;
      await call(me, { op: "invite" });
      const moved = await Promise.all(moving.map(async id => {
        if ((await call(me, { op: "link", id })).result !== "ok") return false;
        // They removed the old list earlier. That stays so.
        if ((await call(id, { op: "swap", from: old, id: me })).result !== "ok") await call(me, { op: "unlink", id });
        await call(old, { op: "unlink", id });
        return true;
      }));
      if (moved.includes(false)) return full;
      if (here.ids.includes(old)) await call(me, { op: "unlink", id: old });
      await call(me, { op: "merge", from: old, card: (await call(old, { op: "own" })).card });
      await call(old, { op: "forget" });
      return page();
    }
    case "leave": {
      const { ids } = await call(me, { op: "self" });
      await Promise.all(ids.map(id => call(id, { op: "unlink", id: me })));
      await call(me, { op: "forget" });
      return { name: alias(me), code: null, friends: [] };
    }
  }
  return { status: 422, error: "Unknown request" };
}
