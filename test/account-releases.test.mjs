import test from "node:test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { createFavorites, validFavoriteKey } from "../src/favorites.js";
import { CONNECT_UNAVAILABLE, accountAction, connectLink, createAccount, deriveScopedScoreKey, signInUrl, APP_ORIGIN } from "../src/account.js";
import { buildBotDraftUrl, buildStudioImportUrl, buildChatInviteUrl, openInBotBento, STUDIO_IMPORT_CONTRACT } from "../src/studio-bridge.js";
import { sanitizeExternal, loadReleases, renderChangelogHtml, repoLabel, esc } from "../src/releases.js";
import { scoreBoard } from "../src/online.js";
import { parseChangelog, assertPublicSafe } from "../scripts/sync-releases.mjs";

test("bot drafts leave messages, room links and the selected bot out of the query", () => {
  const requested = buildBotDraftUrl({ id: "blockzero", title:"Block Zero", source:"not-forwarded" }, {
    mode:"play-together", bots:["tactician","trailblazer"], record:false,
    targetBot:"demo-1", roomUrl:"https://arcade.botbento.com/blockzero.html#private",
    prompt:"not-forwarded"
  });
  const url=new URL(requested);
  assert.equal(url.origin,APP_ORIGIN);
  assert.equal(url.search,"?intent=bot-play");
  assert.doesNotMatch(requested,/private|not-forwarded|prompt/);
  const draft=new URLSearchParams(url.hash.slice(1));
  assert.equal(draft.get("id"),"blockzero");
  assert.equal(draft.get("task"),"play-together");
  assert.equal(draft.get("bot"),"demo-1");
  assert.equal(draft.get("styles"),"tactician,trailblazer");
  assert.equal(draft.has("record"),false);
  const story = new URL(buildBotDraftUrl({id:"sunspire"}, {mode:"story-roleplay", record:true,environment:"golden-bazaar"}));
  assert.equal(new URLSearchParams(story.hash.slice(1)).get("record"),"1");
  assert.equal(new URLSearchParams(story.hash.slice(1)).get("environment"),"golden-bazaar");
  const showcase = new URL(buildBotDraftUrl({id:"fursan",isShowcase:true,repository:"private-repo"},{}));
  assert.equal(new URLSearchParams(showcase.hash.slice(1)).get("kind"),"showcase");
  assert.doesNotMatch(showcase.href,/private-repo|record=/);
});

test("player updates group game changes by day and hide Git bookkeeping even with an older catalog", () => {
  const note = (summary,date="2026-12-24") => ({summary,date,sha:"1bbd118"});
  const log = { commits: [
    note("Merge remote-tracking branch 'origin/arcade/new'"),
    note("Add Frost Station & Olive Citadel"),
    note("Add Frost Station & Olive Citadel"),
    note("Add split-screen practice <beta>"),
    note("Update lobby squads","2026-12-23"),
  ] };
  const html = renderChangelogHtml({},log);
  assert.match(html,/What’s new/);
  assert.equal(html.split("Frost Station &amp; Olive Citadel").length,2);
  assert.match(html,/&lt;beta&gt;/);
  assert.equal(html.split(">2026-12-24<").length,2);
  assert.ok(html.indexOf("Olive Citadel") < html.indexOf("Update lobby squads"));
  assert.doesNotMatch(html,/Merge remote|1bbd118|Recent commits/);
  assert.doesNotMatch(renderChangelogHtml({}, {commits: [note("Merge branch 'demo'")]}), /npm|sync|Merge/);
});

test("Arcade connect and chat need a click and leave embedded navigation to the host", () => {
  const posted = [], status = [];
  const win = Object.assign(new EventTarget(), {
    location: { origin:"https://arcade.botbento.com", assign:assert.fail }, open:assert.fail,
    parent: { postMessage(data,origin) { assert.equal(origin,APP_ORIGIN); posted.push(data); } },
    sessionStorage: memoryStorage(),
  });
  const account = createAccount(memoryStorage(),win,new AbortController().signal);
  assert.deepEqual(posted,[{type:"botbento.arcade.ready.v1"}]);
  accountAction(account,"connect",message=>status.push(message),win);
  accountAction(account,"chat",message=>status.push(message),win);
  assert.deepEqual(posted.slice(1),[{type:"botbento.arcade.connect.v1"},{type:"botbento.arcade.open-chat.v1"}]);
  assert.deepEqual(status,["Confirm account connection in BotBento…"]);
  assert.equal(account.isSignedIn(),false);
});

test("standalone connect preserves the sign-in return URL and chat opens separately", () => {
  const href=signInUrl("https://arcade.botbento.com/blockzero.html"), calls=[];
  const account={embedded:false,signInHref:()=>href,sendHostMessage:assert.fail};
  const win={location:{assign:url=>calls.push(url)},open:(...args)=>calls.push(args)};
  accountAction(account,"connect",assert.fail,win);
  accountAction(account,"chat",assert.fail,win);
  assert.deepEqual(calls,[href,[APP_ORIGIN+"/","_blank","noopener,noreferrer"]]);
});

test("connect leaves the game only while BotBento can finish the connection", async () => {
  const calls = [], told = [], asked = [];
  let reply = () => { throw new TypeError("Failed to fetch"); };
  const win = { location: { origin: "https://arcade.botbento.com", href: "https://arcade.botbento.com/apexgt.html", pathname: "/apexgt.html", search: "", hash: "", assign: url => calls.push(url) }, sessionStorage: memoryStorage() };
  const account = createAccount(memoryStorage(), win, new AbortController().signal, {
    fetchImpl: async (url, init) => { asked.push([url, init.credentials, init.headers]); return reply(); },
  });
  const press = () => accountAction(account, "connect", message => told.push(message), win);

  await press();                                        // switched off: the reply is unreadable
  for (const status of [404, 503]) { reply = () => ({ status }); await press(); }
  assert.deepEqual(calls, []);
  assert.deepEqual(told, Array(3).fill(CONNECT_UNAVAILABLE));

  reply = () => ({ status: 401 });                      // switched on, nobody signed in here yet
  const link = {};
  connectLink(link, account, assert.fail);
  await link.onpointerenter();                          // asks before the press
  await press();
  assert.deepEqual(calls, [signInUrl(win.location.href)]);
  assert.equal(asked.length, 4, "a yes is kept, a no is asked again");
  assert.ok(asked.every(([url, credentials, headers]) => url === APP_ORIGIN + "/api/arcade/state" && credentials === "omit" && !headers));
});

test("leaving the sign-in prompt before a slow response does not interrupt a game", async () => {
  const changes = [];
  const win = {location:{assign:href=>changes.push(href)}};
  let ready;
  const response = new Promise(resolve => { ready = resolve; });
  const account = {canConnect:()=>response,signInHref:()=>"/account"};
  const cancelled = new AbortController();
  const start = accountAction(account,"connect",assert.fail,win,cancelled.signal);
  cancelled.abort();
  ready(true);
  await start;
  assert.deepEqual(changes,[]);
  await accountAction(account,"connect",assert.fail,win);
  assert.deepEqual(changes,["/account"]);
});

test("connection checks recover from a blocked request and never leave a game for a dead end", async () => {
  const changes = [], messages = [];
  const win = { location: { origin:"https://arcade.botbento.com", href:"https://arcade.botbento.com/blockzero.html#private", assign: url => changes.push(url) }, sessionStorage:memoryStorage() };
  const ctl = new AbortController();
  let response = () => { throw new Error("network unavailable"); };
  const account = createAccount(memoryStorage(), win, ctl.signal, { fetchImpl: () => response() });
  const connect = () => accountAction(account, "connect", message => messages.push(message), win);
  await connect();
  for (const status of [200, 403, 429, 502]) {
    response = () => Promise.resolve({ status });
    await connect();
  }
  assert.equal(messages.length, 5);
  assert.deepEqual(changes, []);
  let ready;
  response = () => new Promise(resolve => { ready = resolve; });
  const first = connect(), second = connect();
  await Promise.resolve();
  ready({status:401});
  await Promise.all([first, second]);
  assert.deepEqual(changes, [signInUrl(win.location.href)]);
  assert.ok(!changes[0].includes("private"));
  ctl.abort();
  await connect();
  assert.equal(changes.length, 1);
});

test("a finished connection is announced once, on the load that finished it", () => {
  const session = memoryStorage();
  const packet = { displayName: "Noor", handle: "noor", scoreSeed: "7".repeat(48) };
  const open = hash => createAccount(memoryStorage(), {
    location: { origin: "https://arcade.botbento.com", pathname: "/", search: "", hash }, sessionStorage: session,
  }, new AbortController().signal);
  const account = open("#bb_connect=" + Buffer.from(JSON.stringify(packet)).toString("base64url"));
  assert.equal(account.justConnected(), true);
  assert.equal(account.justConnected(), false);
  assert.equal(open("").justConnected(), false);
  assert.equal(open("#bb_connect=broken").justConnected(), false);
});

test("a host switch isolates linked scores, credentials and guest identity", async (t) => {
  const local = memoryStorage(), session = memoryStorage();
  const scope = "botbento.arcade.board.sunspire/standard";
  local.setItem(scope, "9".repeat(48));
  local.setItem(scope + ".name", "Guest");
  const win = Object.assign(new EventTarget(), {
    parent: { postMessage() {} },
    location: { origin: "https://arcade.botbento.com" },
    sessionStorage: session,
  });
  const account = createAccount(local, win, new AbortController().signal);
  const change = fields => win.dispatchEvent(Object.assign(new Event("message"), {
    source: win.parent, origin: APP_ORIGIN, data: { type: "botbento.arcade.account.v1", ...fields },
  }));
  const board = scoreBoard("sunspire/standard", local, "https://arcade.botbento.com", v => v, account);
  assert.equal(board.name(), "Guest");
  const first = { handle: "one", scoreSeed: "a".repeat(48), accessToken: "test".repeat(8) };
  change(first);
  assert.equal(board.name(), null);
  const fetchMock = t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.notEqual(JSON.parse(init.body).key, local.getItem(scope));
    return Response.json({ name: "Linked", removed: true, rows: [] });
  });
  await board.submit({});
  assert.equal(board.name(), "Linked");
  assert.deepEqual(Object.keys(JSON.parse(fetchMock.mock.calls[0].arguments[1].body)).sort(), ["key", "run"]);
  assert.equal(local.getItem(scope + ".name"), "Guest");
  await board.remove();
  assert.equal(board.name(), null);
  change({ ...first, leaderboard: true, displayName: "Private Player" });
  await board.submit({});
  const linked = JSON.parse(fetchMock.mock.calls[2].arguments[1].body);
  assert.deepEqual(linked, { handle: "one", run: {}, key: await account.scopedScoreKey("sunspire/standard") });
  change({ handle: "two" });
  assert.equal(board.name(), null);
  assert.equal(board.canRemove(), false);
  assert.equal(await account.scopedScoreKey("sunspire/standard"), null);
  assert.ok(!JSON.stringify(session.dump()).includes(first.accessToken));
  assert.ok(!JSON.stringify(local.dump()).includes(first.scoreSeed));
  await assert.rejects(board.submit({}), /Reconnect/);
  assert.equal(fetchMock.mock.callCount(), 3);
  change(first);
  const pending = board.submit({});
  change({ handle: "three", scoreSeed: "b".repeat(48) });
  await assert.rejects(pending, /account changed/);
  assert.equal(fetchMock.mock.callCount(), 3);
  change({ connected: false });
  assert.equal(board.name(), "Guest");
});

test("standalone handoff reads UTF-8 and restores one account only in its tab", () => {
  const local = memoryStorage(), session = memoryStorage();
  const displayName = "نور 🌿";
  const packet = { displayName, handle: "noor", scoreSeed: "7".repeat(48) };
  const hash = "#bb_connect=" + Buffer.from(JSON.stringify(packet)).toString("base64url");
  const open = (sessionStorage, hash = "") => createAccount(local, {
    location: { origin: "https://arcade.botbento.com", pathname: "/", search: "", hash },
    sessionStorage,
  }, new AbortController().signal);
  assert.equal(open(session, hash).current().displayName, displayName);
  assert.equal(open(session).current().displayName, displayName);
  assert.equal(open(memoryStorage()).current(), null);
  open(session).signOut();
  assert.equal(open(session).current(), null);
});

test("a standalone Studio edition preserves paint and difficulty without the private run", () => {
  const raw = { kind: "game", id: "sunspire", title: "Sunspire" };
  for (const target of ["project", "studio"]) {
    const url = new URL(buildStudioImportUrl(raw, {target, edition:{accent:"#19bedd", difficulty:"expert", target:42}}));
    assert.equal(url.searchParams.get("edition"), "expert-19bedd");
    assert.equal(url.searchParams.get("pageUrl"), "https://arcade.botbento.com/sunspire.html?level=expert&paint=19bedd");
  }
});

function rememberedBrowser(local, packet, fetchImpl) {
  const sessionStorage = memoryStorage(), ctl = new AbortController();
  const win = Object.assign(new EventTarget(), {
    location: { origin: "https://arcade.botbento.com", pathname: "/", search: "",
      hash: packet ? "#bb_connect=" + Buffer.from(JSON.stringify(packet)).toString("base64url") : "" },
    sessionStorage,
  });
  win.parent = win;
  const account = createAccount(local, win, ctl.signal, {fetchImpl});
  return {win, account, sessionStorage, close: () => ctl.abort()};
}

test("remembered Arcade restores once in a new tab without persisting identity or bearer", async () => {
  const local = memoryStorage(), calls = [];
  const packet = { connected: true, remembered: true, handle: "noor", displayName: "Noor",
    scoreSeed: "b".repeat(64), accessToken: "s".repeat(43), leaderboard: true };
  let current = packet;
  const fake = async (url, init) => {
    calls.push([url, init]);
    return {ok:true, json: async () => current};
  };
  const handoff = rememberedBrowser(local, packet, fake);
  assert.equal(handoff.account.leaderboardHandle(), "noor");
  assert.deepEqual(Object.values(local.dump()), ["on"]);
  assert.deepEqual(handoff.sessionStorage.dump(), {});
  handoff.close();
  const next = rememberedBrowser(local, null, fake);
  next.win.dispatchEvent(new Event("focus"));
  assert.equal(await next.account.canConnect(), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], APP_ORIGIN + "/api/arcade/browser-session");
  assert.equal(calls[0][1].method, "POST");
  assert.equal(calls[0][1].credentials, "include");
  assert.equal(calls[0][1].redirect, "error");
  assert.equal(next.account.label(), "@noor");
  assert.equal(next.account.justConnected(), false);
  assert.deepEqual(next.sessionStorage.dump(), {});
  current = {connected:false};
  next.win.dispatchEvent(new Event("focus"));
  await new Promise(r => setImmediate(r));
  assert.equal(next.account.current(), null);
  assert.deepEqual(local.dump(), {});
  next.close();
});

test("Connect retries a lost hover check once without leaving the current game twice", async () => {
  const jumps = [], starts = [];
  const win = {location:{href:"https://arcade.botbento.com/blockzero.html",assign:u=>jumps.push(u)}};
  const ctl = new AbortController();
  let lose;
  const account = createAccount(memoryStorage(), win, ctl.signal, {fetchImpl:(url, init) => {
    starts.push([url, init.credentials]);
    if (starts.length === 1) return new Promise((_,reject) => { lose = reject; });
    return Promise.resolve({status:401});
  }});
  const hover = account.canConnect();
  const press = () => accountAction(account, "connect", assert.fail, win);
  const first = press(), second = press();
  lose(new TypeError("network changed"));
  await Promise.all([hover, first, second]);
  assert.deepEqual(starts, Array(2).fill([APP_ORIGIN+"/api/arcade/state","omit"]));
  assert.deepEqual(jumps,[signInUrl(win.location.href)]);
  ctl.abort();
});

test("a saved player recovers from a lost lookup on Connect, without a second handoff", async () => {
  const local = memoryStorage(), calls = [], jumps = [];
  const grant = {connected:true,remembered:true,handle:"noor",leaderboard:true,
    accessToken:"s".repeat(43),scoreSeed:"b".repeat(64)};
  rememberedBrowser(local,grant,assert.fail).close();
  let release;
  const user = rememberedBrowser(local,null,async (url,init) => {
    calls.push([url,init.credentials]);
    if (calls.length === 1) return new Promise(resolve=>{ release=resolve; });
    if (init.method==="POST") return {ok:true,json:async()=>grant};
    return {status:401};
  });
  user.win.location.assign = u=>jumps.push(u);
  const press=accountAction(user.account,"connect",assert.fail,user.win);
  release({ok:false,status:503});
  await press;
  assert.equal(user.account.label(),"@noor");
  assert.equal(user.account.leaderboardHandle(),"noor");
  assert.deepEqual(jumps,[]);
  assert.deepEqual(calls,Array(2).fill([APP_ORIGIN+"/api/arcade/browser-session","include"]));
  assert.deepEqual(user.sessionStorage.dump(),{});
  assert.deepEqual(Object.values(local.dump()),["on"]);
  user.close();
});

test("a saved connection never becomes a fresh consent prompt on outage, throttle or sign out", async () => {
  for (const status of [0,429,503,"cancel","signout"]) {
    const local = memoryStorage(), jumps = [], messages = [];
    const grant = {connected:true,remembered:true,handle:"noor",scoreSeed:"b".repeat(64),accessToken:"s".repeat(43)};
    rememberedBrowser(local, grant, assert.fail).close();
    let lookups = 0, finish;
    const tab = rememberedBrowser(local,null,async (_,init) => {
      if (init.method!=="POST") return {status:401};
      lookups++;
      if (typeof status==="string") return new Promise(resolve=>{ finish=resolve; });
      if (!status) throw new TypeError("lost network");
      return {ok:false,status};
    });
    tab.win.location.assign = u=>jumps.push(u);
    const ctl = new AbortController();
    const task = accountAction(tab.account,"connect",m=>messages.push(m),tab.win,ctl.signal);
    if (status==="signout") tab.account.signOut();
    if (status==="cancel") ctl.abort();
    finish?.({ok:false,status:503});
    await task;
    assert.deepEqual(jumps,[],String(status));
    assert.equal(lookups,status===0||status===503?2:1);
    assert.equal(tab.account.current(),null);
    assert.deepEqual(Object.values(local.dump()),status==="signout"?[]:["on"]);
    if (typeof status==="number") assert.deepEqual(messages,[CONNECT_UNAVAILABLE]);
    if (status==="cancel") assert.deepEqual(messages,[]);
    tab.close();
  }
});

test("a confirmed expired login can still open a fresh connection", async () => {
  const local=memoryStorage(), jumps=[];
  rememberedBrowser(local,{connected:true,remembered:true,handle:"noor",
    scoreSeed:"b".repeat(64),accessToken:"s".repeat(43)},assert.fail).close();
  const tab=rememberedBrowser(local,null,async (_,init)=>init.method==="POST"
    ? {ok:true,json:async()=>({connected:false})} : {status:401});
  tab.win.location.assign=u=>jumps.push(u);
  await accountAction(tab.account,"connect",assert.fail,tab.win);
  assert.equal(jumps.length,1);
  assert.deepEqual(local.dump(),{});
  tab.close();
});

test("sign out during a refresh cannot restore the player or keep another tab connected", async () => {
  const local = memoryStorage();
  const grant = { connected: true, remembered: true, handle: "noor",
    scoreSeed: "b".repeat(64), accessToken: "s".repeat(43) };
  let finish;
  const fake = async (_, opts) => opts.method === "DELETE" ? {ok:true} : new Promise(resolve => {finish = resolve});
  const a = rememberedBrowser(local, grant, fake);
  const b = rememberedBrowser(local, grant, fake);
  a.win.dispatchEvent(new Event("focus"));
  a.account.signOut();
  b.win.dispatchEvent(Object.assign(new Event("storage"), {key:null}));
  finish({ok:true, json: async () => grant});
  await new Promise(r => setImmediate(r));
  assert.equal(a.account.current(), null);
  assert.equal(b.account.current(), null);
  assert.deepEqual(local.dump(), {});
  a.close();
  b.close();
});

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

test("favorites validates keys, toggles, persists, and merges server items", () => {
  const storage = memoryStorage();
  const favs = createFavorites(storage);
  assert.equal(validFavoriteKey("game:frostline"), true);
  assert.equal(validFavoriteKey("showcase:fursan"), true);
  assert.equal(validFavoriteKey("asset:sunspire"), true);
  assert.equal(validFavoriteKey("bad:../x"), false);
  assert.equal(favs.toggle("game:frostline"), true);
  assert.equal(favs.toggle("showcase:fursan"), true);
  assert.equal(favs.count(), 2);
  assert.equal(favs.count("game:"), 1);
  assert.throws(() => favs.toggle("invalid"));

  const reloaded = createFavorites(storage);
  assert.equal(reloaded.has("game:frostline"), true);
  assert.equal(reloaded.merge(["asset:ionwake", "game:frostline", "evil:<script>"]), true);
  assert.deepEqual(reloaded.list().sort(), ["asset:ionwake", "game:frostline", "showcase:fursan"]);
  assert.equal(reloaded.toggle("game:frostline"), false);
  assert.equal(reloaded.has("game:frostline"), false);
});

test("signInUrl allows only trusted origins and strips hashes", () => {
  assert.equal(
    signInUrl("https://arcade.botbento.com/sunspire.html?arena=1#race=abc"),
    `${APP_ORIGIN}/arcade/connect?returnTo=${encodeURIComponent("https://arcade.botbento.com/sunspire.html?arena=1")}`,
  );
  assert.equal(
    signInUrl("https://evil.example/phish"),
    `${APP_ORIGIN}/arcade/connect?returnTo=${encodeURIComponent("https://arcade.botbento.com/")}`,
  );
  assert.equal(
    signInUrl("javascript:alert(1)"),
    `${APP_ORIGIN}/arcade/connect?returnTo=${encodeURIComponent("https://arcade.botbento.com/")}`,
  );
});

test("account bridge accepts only app.botbento.com parent messages and derives deterministic 48-hex score keys", async () => {
  const storage = memoryStorage();
  const session = memoryStorage();
  const sent = [];
  const win = Object.assign(new EventTarget(), {
    parent: { postMessage: (data, target) => sent.push([data, target]) },
    location: { origin: "https://arcade.botbento.com", href: "https://arcade.botbento.com/", hash: "", pathname: "/", search: "" },
    sessionStorage: session,
  });
  const ctl = new AbortController();
  const mergedFavs = [];
  const acct = createAccount(storage, win, ctl.signal);
  acct.onFavorites((list) => mergedFavs.push(...list));
  assert.deepEqual(sent, [[{ type: "botbento.arcade.ready.v1" }, APP_ORIGIN]]);
  assert.equal(acct.isSignedIn(), false);

  const seed = "a1b2c3d4e5f6".repeat(5);
  // Untrusted origin ignored.
  win.dispatchEvent(Object.assign(new Event("message"), {
    origin: "https://app.botbento.com.evil",
    source: win.parent,
    data: { type: "botbento.arcade.account.v1", handle: "mallory", displayName: "Mallory", scoreSeed: seed },
  }));
  assert.equal(acct.isSignedIn(), false);

  // Trusted origin accepted; access token stays in sessionStorage only.
  const demoBearer = ["demo", "bearer", "0123456789abcdef"].join("_");
  const accountPacket = {
    type: "botbento.arcade.account.v1",
    handle: "@diaa",
    displayName: "Diaa",
    scoreSeed: seed,
    favorites: ["showcase:fursan"],
    bots: [{ id: "astra-1", name: "ASTRA", role: "Lead" }],
  };
  accountPacket.accessToken = demoBearer;
  win.dispatchEvent(Object.assign(new Event("message"), {
    origin: APP_ORIGIN,
    source: win.parent,
    data: accountPacket,
  }));
  assert.equal(acct.isSignedIn(), true);
  assert.equal(acct.label(), "@diaa");
  assert.deepEqual(mergedFavs, ["showcase:fursan"]);
  assert.equal(acct.bots().length, 1);
  assert.equal(JSON.stringify(storage.dump()).includes(demoBearer), false);
  assert.equal(JSON.stringify(session.dump()).includes(demoBearer), true);

  const k1 = await acct.scopedScoreKey("sunspire/standard");
  const k2 = await deriveScopedScoreKey(seed, "sunspire/standard");
  const k3 = await acct.scopedScoreKey("frostline/standard");
  assert.match(k1, /^[a-f0-9]{48}$/);
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);

  // scoreBoard uses account-scoped key when signed in.
  const prevFetch = globalThis.fetch;
  let postedBody = null;
  globalThis.fetch = async (_url, init) => {
    postedBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ name: "Gold Fox 1234", rows: [{ rank: 1, name: "Gold Fox 1234", score: 500 }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const board = scoreBoard("sunspire/standard", storage, "https://arcade.botbento.com", (x) => x, acct);
    await board.submit({ ticks: 10 });
    assert.equal(postedBody.key, k1);
  } finally {
    globalThis.fetch = prevFetch;
  }

  // Favorite sync posts to parent frame.
  assert.deepEqual(await acct.syncFavorite("game:sunspire", true), { synced: true });
  assert.deepEqual(sent.at(-1), [{ type: "botbento.arcade.favorite.v1", key: "game:sunspire", saved: true }, APP_ORIGIN]);

  acct.signOut();
  assert.equal(acct.isSignedIn(), false);
  ctl.abort();
});

test("standalone syncScore omits embedded type field and signOut revokes the bearer token", async () => {
  const storage = memoryStorage();
  const session = memoryStorage();
  const calls = [];
  const demoBearer = ["standalone", "bearer", "0123456789abcdef"].join("_");
  const grant = {
    connected: true,
    handle: "diaa",
    displayName: "Diaa",
    favorites: ["game:sunspire"],
  };
  grant.accessToken = demoBearer;
  const encoded = Buffer.from(JSON.stringify(grant), "utf8").toString("base64url");
  const win = Object.assign(new EventTarget(), {
    location: {
      origin: "https://arcade.botbento.com",
      href: "https://arcade.botbento.com/#bb_connect=" + encoded,
      hash: "#bb_connect=" + encoded,
      pathname: "/",
      search: "",
    },
    history: { replaceState: () => {} },
    sessionStorage: session,
  });
  win.parent = win;
  const ctl = new AbortController();
  const acct = createAccount(storage, win, ctl.signal, {
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, auth: init.headers?.Authorization, body: init.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  const merged = [];
  acct.onFavorites((list) => merged.push(...list));
  assert.deepEqual(merged, ["game:sunspire"]);

  const res = await acct.syncScore({ gameId: "sunspire", difficulty: "standard", score: 1234.8, rank: 2, boardName: "Gold Fox" });
  assert.deepEqual(res, { synced: true });
  assert.equal(calls[0].url, `${APP_ORIGIN}/api/arcade/scores`);
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].auth, "Bearer " + demoBearer);
  assert.deepEqual(Object.keys(calls[0].body).sort(), ["boardName", "difficulty", "gameId", "rank", "score"]);
  assert.deepEqual(calls[0].body, { gameId: "sunspire", difficulty: "standard", score: 1234, rank: 2, boardName: "Gold Fox" });

  acct.signOut();
  assert.equal(calls[1].url, `${APP_ORIGIN}/api/arcade/token`);
  assert.equal(calls[1].method, "DELETE");
  assert.equal(calls[1].auth, "Bearer " + demoBearer);
  assert.equal(session.getItem("botbento.arcade.sessionToken.v1"), null);
  ctl.abort();
});

test("studio bridge uses fork URL for MIT game clones, omits private asset URLs, and posts when embedded", () => {
  const cloneUrl = buildStudioImportUrl({ kind: "game", id: "sunspire", title: "Sunspire Courtyard" }, { target: "clone" });
  assert.equal(cloneUrl, `${APP_ORIGIN}/projects/arcade-sunspire/fork`);

  const editionClone = buildStudioImportUrl(
    { kind: "game", id: "sunspire", title: "Sunspire Courtyard" },
    { target: "clone", edition: { accent: "#11caba", difficulty: "expert" } },
  );
  assert.equal(editionClone, `${APP_ORIGIN}/projects/arcade-sunspire/fork?edition=expert-11caba`);

  const privateStudio = buildStudioImportUrl(
    {
      kind: "showcase",
      id: "fursan",
      title: "Fursan Al-Hasanat",
      repoVisibility: "private",
      assetUrl: "https://example.com/secret.glb",
      sourceUrl: "https://github.com/djasha/botbento-fursan",
    },
    { target: "studio" },
  );
  const parsed = new URL(privateStudio);
  assert.equal(parsed.origin, APP_ORIGIN);
  assert.equal(parsed.searchParams.get("intent"), STUDIO_IMPORT_CONTRACT.queryIntent);
  assert.equal(parsed.searchParams.get("repoVisibility"), "private");
  assert.equal(parsed.searchParams.get("assetUrl"), null);
  assert.equal(parsed.searchParams.get("sourceUrl"), "https://github.com/djasha/botbento-fursan");

  const invite = buildChatInviteUrl({
    gameId: "frostline",
    title: "Frostline",
    inviteUrl: "https://arcade.botbento.com/frostline.html#race=" + "a".repeat(32),
  });
  assert.match(invite, /^https:\/\/app\.botbento\.com\/\?intent=arcade-invite/);

  const posted = [];
  const res = openInBotBento(
    { kind: "asset", id: "sunspire", title: "Astrolabe", assetUrl: "https://arcade.botbento.com/artifacts/sunspire.glb" },
    { target: "studio", account: { embedded: true, sendHostMessage: (p) => (posted.push(p), true) } },
  );
  assert.equal(res.mode, "embedded");
  assert.equal(posted[0].type, STUDIO_IMPORT_CONTRACT.postMessageType);
});

test("releases parser, sanitizer, loader, and HTML escaping reject unsafe data", async () => {
  const parsed = parseChangelog("## [0.2.0-alpha] - 2026-12-15\n### Added\n- **Poster V3** rendered\n");
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].version, "0.2.0-alpha");
  assert.equal(parsed[0].sections[0].items[0], "Poster V3 rendered");

  assert.throws(() => assertPublicSafe("x", ["path ", "/", "Users", "/alice/secret"].join("")));
  assert.throws(() => assertPublicSafe("x", ["mail ", "alice", "@", "example.com"].join("")));
  assert.equal(repoLabel("https://github.com/djasha/botbento-fursan"), "djasha/botbento-fursan");
  assert.equal(esc('<img onerror="x">'), "&lt;img onerror=&quot;x&quot;&gt;");

  assert.equal(sanitizeExternal({ id: "../bad", title: "X", description: "Y", cover: { url: "releases/x.webp" } }), null);
  assert.equal(sanitizeExternal({ id: "ok", title: "X", description: "Y", cover: { url: "javascript:alert(1)" } }), null);

  const catalog = await loadReleases(async () =>
    new Response(
      JSON.stringify({
        schemaVersion: 1,
        updatedAt: "2026-12-15",
        external: [
          {
            id: "fursan",
            title: "Fursan <3",
            description: "Desc",
            cover: { url: "releases/fursan-cover.webp" },
            changelog: parsed,
          },
        ],
        games: { sunspire: { updatedAt: "2026-12-15", latestSha: "76250d8", commits: [{ sha: "76250d8", date: "2026-12-15", summary: "Init" }] } },
      }),
      { status: 200 },
    ),
  );
  assert.equal(catalog.external.length, 1);
  const html = renderChangelogHtml(catalog.external[0], null);
  assert.match(html, /v0\.2\.0-alpha/);
  assert.equal(html.includes("<script"), false);
});

test("a private showcase only exports the curated notes and media to both feeds", async () => {
  const { readFile } = await import("node:fs/promises");
  const json = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
  const [project, catalog] = await Promise.all([
    json("../releases/fursan.json"), json("../public/releases/catalog.json")
  ]);
  const item = catalog.external.find(entry => entry.id === project.id);
  const packed = existsSync(new URL("../public/fursan-play/index.html", import.meta.url));
  const playUrl = packed ? "https://arcade.botbento.com/fursan-play/index.html" : null;
  assert.equal(project.playUrl, null);
  assert.deepEqual(item, { ...project, playUrl });
  assert.equal(item.repoVisibility, "private");
  assert.equal(item.repository, null);
  assert.deepEqual(item.recentCommits, []);
  assert.equal(item.playUrl, playUrl);
  assert.equal(item.changelog[0].version, item.version);
  assert.ok(item.gallery.length > 0);
  assert.doesNotMatch(JSON.stringify(item), /workers\.dev|\.private\/|review\.key/);
});
