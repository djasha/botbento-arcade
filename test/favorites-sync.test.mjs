import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { APP_ORIGIN, createAccount } from "../src/account.js";
import { createFavorites, FAVORITES_KEY } from "../src/favorites.js";

function storage() {
  const store = new Map();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
}
const guest = "game:guest";
const star = "game:blockzero";
const alt = "game:sunspire";
const origin = "https://arcade.botbento.com";
const grant = { handle: "ava", scoreSeed: "3".repeat(48), accessToken: "t".repeat(34), favorites: [star] };

function open({ local = storage(), session = storage(), handoff, request, embedded = false }) {
  const ctl = new AbortController();
  const win = Object.assign(new EventTarget(), {
    document: new EventTarget(),
    location: { origin, pathname: "/", search: "", hash: handoff ?
      "#bb_connect=" + Buffer.from(JSON.stringify(handoff)).toString("base64url") : "" },
    sessionStorage: session,
    history: { replaceState() {} },
  });
  const posted = [];
  win.parent = embedded ? { postMessage(message) { posted.push(message); } } : win;
  const host = (data) => win.dispatchEvent(Object.assign(new Event("message"), {
    source: win.parent, origin: APP_ORIGIN, data: { type: "botbento.arcade.account.v1", ...data },
  }));
  const calls = [];
  const account = createAccount(local, win, ctl.signal, { fetchImpl: async (url, init) => {
    calls.push({ url, init });
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    return request ? request(url, init) : Response.json({ ok: true });
  } });
  const favorites = createFavorites(local);
  account.onFavorites((list, connected) => favorites.setAccount(connected ? list : null));
  return { account, favorites, win, local, session, calls, posted, host, ctl };
}

test("host snapshots replace stars, including removals and empty lists, without touching guest storage or rejoining games", async () => {
  const local = storage();
  createFavorites(local).toggle(guest);
  const { account, favorites, calls, host, posted } = open({ local, embedded: true });
  assert.deepEqual(favorites.list(), [guest]);
  let identities = 0;
  account.listen(() => identities++);
  host(grant);
  assert.deepEqual(favorites.list(), [star]);
  const version = account.identityVersion();
  host({ ...grant, favorites: [alt, "../no", alt] });
  assert.deepEqual(favorites.list(), [alt]);
  assert.equal(account.identityVersion(), version);
  assert.equal(identities, 2);
  host({ ...grant, favorites: [] });
  assert.deepEqual(favorites.list(), []);
  await account.syncFavorite(star, favorites.toggle(star));
  assert.equal(posted.at(-1).type, "botbento.arcade.favorite.v1");
  assert.equal(local.getItem(FAVORITES_KEY), JSON.stringify([guest]));
  host({ handle: "bea", scoreSeed: "5".repeat(48) });
  assert.deepEqual(favorites.list(), []);
  host({ connected: false });
  assert.deepEqual(favorites.list(), [guest]);
  assert.equal(calls.length, 0);
});

test("standalone session restores only its stars, refreshes cross-device changes and returns to the guest set on revoke", async () => {
  const local = storage(), session = storage();
  createFavorites(local).toggle(guest);
  const first = open({ local, session, handoff: grant });
  assert.deepEqual(first.favorites.list(), [star]);
  await first.account.syncFavorite(alt, first.favorites.toggle(alt));
  assert.deepEqual(createFavorites(local).list(), [guest]);
  first.ctl.abort();
  const tab = open({ local, session, request: () => Response.json({ ...grant, favorites: [alt] }) });
  tab.win.dispatchEvent(new Event("pageshow"));
  await settle();
  assert.deepEqual(tab.favorites.list(), [alt]);
  assert.equal(tab.calls.length, 1);
  const { url, init } = tab.calls[0];
  assert.equal(url, APP_ORIGIN + "/api/arcade/state");
  assert.equal(init.headers.Authorization, "Bearer " + grant.accessToken);
  assert.equal(init.credentials, "omit");
  assert.equal(init.referrerPolicy, "no-referrer");
  assert.equal(init.cache, "no-store");
  assert.equal(tab.account.current().hasScoreSeed, true);
  tab.ctl.abort();
  const expired = open({ local, session, request: () => new Response(null, { status: 401 }) });
  expired.win.dispatchEvent(new Event("pageshow"));
  await settle();
  assert.equal(expired.account.isSignedIn(), false);
  assert.deepEqual(expired.favorites.list(), [guest]);
  assert.equal(open({ local, session }).account.current(), null);
});

test("a stale read cannot undo a tap or bring back a signed out user", async () => {
  let release;
  const tab = open({ handoff: grant, request: (_, init) =>
    init.method === "POST" ? Response.json({ ok: true }) : new Promise((resolve) => { release = resolve; }) });
  tab.win.dispatchEvent(new Event("pageshow"));
  await settle();
  await tab.account.syncFavorite(star, tab.favorites.toggle(star));
  release(Response.json(grant));
  await settle();
  assert.deepEqual(tab.favorites.list(), []);
  tab.win.dispatchEvent(new Event("focus"));
  await settle();
  tab.account.signOut();
  release(Response.json(grant));
  await settle();
  assert.deepEqual(tab.favorites.list(), []);
  assert.equal(tab.account.current(), null);
});

test("rapid add/remove cannot arrive in reverse order, offline refresh preserves the tab cache", async () => {
  let release;
  const tab = open({ handoff: grant, request: (_, init) => {
    if (init.method !== "POST") throw new Error("offline");
    if (JSON.parse(init.body).saved) return new Promise((resolve) => { release = resolve; });
    return Response.json({ ok: true });
  } });
  const add = tab.account.syncFavorite(alt, tab.favorites.toggle(alt));
  const remove = tab.account.syncFavorite(alt, tab.favorites.toggle(alt));
  await settle();
  assert.equal(tab.calls.length, 1);
  release(Response.json({ ok: true }));
  await Promise.all([add, remove]);
  assert.deepEqual(tab.calls.map(({init}) => JSON.parse(init.body).saved), [true, false]);
  tab.win.dispatchEvent(new Event("focus"));
  await settle();
  assert.deepEqual(tab.favorites.list(), [star]);
  const back = open({ local: tab.local, session: tab.session });
  assert.deepEqual(back.favorites.list(), [star]);
});

test("returning via Back cannot restore a signed-out tab or overwrite the next player", async () => {
  const session = storage();
  const old = open({ session, handoff: grant });
  const next = open({ session, handoff: { handle: "kim", favorites: [alt], accessToken: "k".repeat(30) },
    request: () => Response.json({ favorites: [alt] }) });
  const showRestored = () => old.win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  showRestored();
  await settle();
  assert.equal(old.account.label(), "@kim");
  assert.deepEqual(old.favorites.list(), [alt]);
  assert.equal(old.calls[0].init.headers.Authorization, "Bearer " + "k".repeat(30));
  next.account.signOut();
  showRestored();
  await settle();
  assert.equal(old.account.current(), null);
  assert.deepEqual(old.favorites.list(), []);
  assert.equal(old.calls.length, 1);
});

test("only the newest 200 account stars survive a new save and removals on another device", async () => {
  const list = Array.from({ length: 200 }, (_, i) => "game:g" + i);
  const tab = open({ handoff: { ...grant, favorites: list },
    request: () => Response.json({ favorites: [] }) });
  await tab.account.syncFavorite(star, tab.favorites.toggle(star));
  assert.equal(tab.favorites.count(), 200);
  assert.ok(tab.favorites.has(list[0]));
  assert.ok(!tab.favorites.has(list.at(-1)));
  tab.win.document.dispatchEvent(new Event("visibilitychange"));
  await settle();
  assert.deepEqual(tab.favorites.list(), []);
});

const back = (win) => win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));

test("Back also refreshes tabs originally opened as guest or with a tokenless player", async () => {
  for (const handoff of [null, { handle: "old", favorites: [alt] }]) {
    const session = storage();
    const tab = open({ session, handoff, request: () => Response.json(grant) });
    open({ session, handoff: grant });
    back(tab.win);
    await settle();
    assert.equal(tab.account.label(), "@ava");
    assert.deepEqual(tab.favorites.list(), [star]);
    assert.equal(tab.calls.length, 1);
  }
});

test("a restored frame drops the old player's stars and asks its host to reconnect", () => {
  const tab = open({ embedded: true });
  tab.host(grant);
  const count = tab.posted.length;
  back(tab.win);
  assert.equal(tab.account.current(), null);
  assert.deepEqual(tab.favorites.list(), []);
  assert.equal(tab.posted.length, count + 1);
  assert.equal(tab.posted.at(-1).type, "botbento.arcade.ready.v1");
  tab.host({ handle: "next", favorites: [alt] });
  assert.deepEqual(tab.favorites.list(), [alt]);
  assert.equal(tab.calls.length, 0);
});

test("a previous player's in-flight read and write never block the next player's state", async () => {
  const session = storage(), blocked = [];
  const next = { handle: "kim", accessToken: "k".repeat(30), favorites: [alt] };
  const tab = open({ session, handoff: grant, request: (_, init) => {
    if (init.headers.Authorization === "Bearer " + next.accessToken) return Response.json(next);
    return new Promise((resolve) => blocked.push(resolve));
  } });
  tab.win.dispatchEvent(new Event("pageshow"));
  const written = tab.account.syncFavorite(star, tab.favorites.toggle(star));
  await settle();
  assert.equal(blocked.length, 2);
  open({ session, handoff: { ...next, favorites: [] } });
  back(tab.win);
  await settle();
  assert.deepEqual(tab.favorites.list(), [alt]);
  for (const resolve of blocked) resolve(new Response(null, { status: 401 }));
  assert.deepEqual(await written, { synced: false });
  assert.equal(tab.account.label(), "@kim");
  assert.deepEqual(tab.favorites.list(), [alt]);
});
