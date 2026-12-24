import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { playerId } from "../worker/board.js";
import { collectFeed, digest, friendCall, friendList, friendRequest, validPlay, MAX_FRIENDS, MAX_PLAYS } from "../worker/social.js";
import { titles } from "../src/catalog.js";
import { createFriends, inviteCode, inviteLink } from "../src/friends.js";

const games = new Set(titles.map(g => g.id));
const store = () => { const db = new DatabaseSync(":memory:"); return { exec: (sql, ...v) => db.prepare(sql).all(...v) }; };
const key = n => n.toString(16).padStart(48, "0");
const play = { game: "coastline", level: "standard", score: 41230, seconds: 58 };

// One small object for each player, as the Worker keeps them.
function service(now) {
  const people = new Map();
  const call = async (id, message) => {
    if (!people.has(id)) people.set(id, friendList(store(), id, now));
    return friendCall(people.get(id), message);
  };
  return { people, call, ask: (n, op, extra) => friendRequest({ key: key(n), op, ...extra }, call, games) };
}

test("the public feed repeats only names, scores and rounded times from the boards", async () => {
  const db = store();
  db.exec("CREATE TABLE runs(player TEXT PRIMARY KEY,score INTEGER,recorded INTEGER)");
  assert.deepEqual(digest(db), { top: null, recent: [], players: 0 });
  const ids = await Promise.all([1, 2].map(n => playerId(key(n), "coastline/standard")));
  db.exec("INSERT INTO runs VALUES(?,?,?)", ids[0], 900, 1_800_000_012_345);
  db.exec("INSERT INTO runs VALUES(?,?,?)", ids[1], 1200, 1_800_000_099_999);
  const board = digest(db);
  assert.equal(board.players, 2);
  assert.equal(board.top.score, 1200);
  assert.deepEqual(Object.keys(board.recent[0]).sort(), ["at", "name", "score"]);
  assert.ok(board.recent.every(r => r.at % 60000 === 0));
  assert.ok(!ids.some(id => JSON.stringify(board).includes(id)));

  const asked = [];
  const feed = await collectFeed(["coastline", "skyloom", "lantern"], async (game, level) => {
    asked.push(game + "/" + level);
    if (game === "skyloom") throw new Error("busy");
    return game === "coastline" && level !== "relaxed" ? board : digest(db) && { top: null, recent: [], players: 0 };
  }, 5);
  assert.equal(asked.length, 7, "Lantern Atlas has one board");
  assert.equal(feed.at, 5);
  assert.deepEqual(Object.keys(feed.tops), ["coastline"]);
  assert.equal(feed.recent.length, 4);
  assert.ok(feed.recent[0].at >= feed.recent.at(-1).at);
  assert.deepEqual(feed.recent.map(r => r.first), feed.recent.map(r => r.score === 1200));
});

test("friends see each other only after an invite is accepted, and either side can end it", async () => {
  const { ask } = service();
  assert.deepEqual((await ask(1, "read")).friends, []);
  assert.equal((await ask(1, "read")).code, null, "Reading must not start sharing");
  const { code } = await ask(1, "invite");
  assert.match(code, /^[a-f0-9]{48}$/);
  assert.equal((await ask(1, "invite")).code, code);
  const joined = await ask(2, "add", { code });
  assert.equal(joined.friends.length, 1);
  assert.equal(joined.added, joined.friends[0].name);
  assert.equal((await ask(1, "read")).friends.length, 1, "Both sides see the friendship");
  assert.equal((await ask(3, "read")).friends.length, 0);

  assert.deepEqual(await ask(1, "play", { play }), { saved: true });
  const [card] = (await ask(2, "read")).friends;
  assert.deepEqual(Object.keys(card).sort(), ["best", "id", "name", "plays", "seconds"]);
  assert.equal(card.best.coastline, 41230);
  assert.equal(card.seconds.coastline, 58);
  assert.equal(card.plays[0].at % 60000, 0);
  for (let i = 0; i < 20; i++) await ask(1, "play", { play: { ...play, score: i } });
  assert.equal((await ask(2, "read")).friends[0].plays.length, MAX_PLAYS);
  assert.equal((await ask(2, "read")).friends[0].best.coastline, 41230);

  const text = JSON.stringify(await ask(2, "read"));
  assert.ok(!text.includes(key(1)) && !text.includes(code), "A friend never receives a key or an invite");
  await ask(2, "remove", { id: card.id });
  assert.equal((await ask(1, "read")).friends.length, 0);
  assert.equal((await ask(2, "read")).friends.length, 0);
});

test("old, own and broken invites are refused, and leaving forgets everything", async () => {
  const { ask, people } = service();
  const { code } = await ask(1, "invite");
  assert.equal((await ask(1, "add", { code })).status, 409);
  assert.equal((await ask(2, "add", { code: "nope" })).status, 422);
  assert.equal((await ask(2, "add", { code: code.slice(0, 32) + "0".repeat(16) })).status, 404);
  const renewed = (await ask(1, "invite", { renew: true })).code;
  assert.notEqual(renewed, code);
  assert.equal((await ask(2, "add", { code })).status, 404);
  await ask(2, "add", { code: renewed });
  await ask(1, "play", { play });
  assert.deepEqual((await ask(1, "leave")).friends, []);
  assert.deepEqual((await ask(2, "read")).friends, []);
  assert.equal([...people.values()][0].code(), null);
  assert.deepEqual(await ask(1, "play", { play }), { saved: false }, "Nothing is kept after leaving");
  assert.equal((await friendRequest({ key: "short", op: "read" }, null, games)).status, 400);
  assert.equal((await ask(1, "other")).status, 422);
});

test("a friends list stays bounded and a play must be a possible one", async () => {
  const { ask } = service();
  const { code } = await ask(1, "invite");
  for (let i = 0; i < MAX_FRIENDS; i++) assert.equal((await ask(100 + i, "add", { code })).friends.length, 1);
  assert.equal((await ask(99, "add", { code })).status, 409);
  assert.equal((await ask(1, "read")).friends.length, MAX_FRIENDS);
  assert.ok(validPlay(play, games));
  for (const bad of [null, {}, { ...play, game: "nope" }, { ...play, level: "easy" }, { ...play, score: -1 }, { ...play, score: 1.5 }, { ...play, seconds: 1e9 }, { ...play, score: "9" }])
    assert.equal(validPlay(bad, games), false);
  assert.equal((await ask(1, "play", { play: { ...play, game: "nope" } })).status, 422);
});

test("the browser shares nothing before an invite, and keeps nicknames to itself", async () => {
  const kept = new Map(), storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) };
  const sent = [];
  const load = async (url, init) => { const body = JSON.parse(init.body); sent.push(body); assert.equal(init.credentials, "omit"); return Response.json({ name: "Coral Kite", code: body.op === "leave" ? null : "ab".repeat(24), friends: [{ id: "c".repeat(32), name: "Jade Fox" }] }); };
  const friends = createFriends({ storage, base: "https://arcade.test", load });
  assert.equal(await friends.share(play), null);
  assert.deepEqual(await friends.read(), { name: null, code: null, friends: [] });
  assert.equal(sent.length, 0, "No request without a friends list");
  const { code, friends: [friend] } = await friends.invite();
  assert.equal(inviteCode(new URL(inviteLink(code, "https://arcade.test/")).hash), code);
  assert.equal(inviteCode("#friend=xyz"), null);
  await friends.share(play);
  assert.deepEqual(sent.at(-1).play, play);
  friends.rename(friend.id, "  Sam  ");
  assert.equal(friends.nameOf(friend), "Sam");
  await friends.read();
  assert.ok(!JSON.stringify(sent).includes("Sam"));
  await friends.leave();
  const before = sent.length;
  await friends.share(play);
  assert.equal(sent.length, before);
});

test("looking at the list while a friend is accepting does not lose them", async () => {
  let time = 1_800_000_000_000;
  const { ask, call } = service(() => time);
  const { code } = await ask(1, "invite");
  const [me, them] = (await Promise.all([1, 2].map(n => playerId(key(n), "friends")))).map(id => id.slice(0, 32));
  // The first half of accepting: my side is written and theirs isn't yet.
  await call(me, { op: "accept", id: them, secret: code.slice(32) });
  assert.deepEqual((await ask(1, "read")).friends, []);
  await call(them, { op: "link", id: me });
  assert.equal((await ask(1, "read")).friends.length, 1);
  // Someone who really left is dropped once that minute is over.
  await call(them, { op: "forget" });
  time += 60_000;
  assert.deepEqual((await ask(1, "read")).friends, []);
  assert.deepEqual((await call(me, { op: "self" })).ids, []);
});

test("each account keeps its own friends list, on any browser", async () => {
  const kept = new Map(), storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) };
  let seed = null, hold;
  const account = { current: () => (seed ? { hasScoreSeed: true } : null), scopedScoreKey: async () => seed.repeat(48) };
  const asked = [];
  const load = async (url, init) => { asked.push(JSON.parse(init.body)); await hold; return Response.json({ name: "Coral Kite", code: "ab".repeat(24), friends: [] }); };
  const friends = createFriends({ storage, account, base: "https://arcade.test", load });
  assert.equal(friends.known(), false);
  await friends.invite();
  assert.ok(friends.on() && friends.known());
  seed = "e";
  assert.ok(!friends.on() && friends.known(), "The account may have friends from another browser");
  // Signing out during a request must not switch sharing on for the wrong list.
  let release;
  hold = new Promise(done => { release = done; });
  kept.delete("botbento.arcade.friends.v1.on");
  const reading = friends.read();
  await new Promise(done => setTimeout(done));
  assert.equal(asked.at(-1).key, "e".repeat(48));
  seed = null;
  release();
  await assert.rejects(reading, /account changed/, "The old account's list must not reach the page");
  assert.equal(friends.on(), false);
  seed = "e";
  assert.equal(friends.on(), true);
});

test("friends made before connecting can move into the account", async () => {
  const { ask, people } = service();
  const { code } = await ask(1, "invite");
  await ask(2, "add", { code });
  await ask(3, "add", { code });
  await ask(1, "play", { play });
  // Player 9 is the account. It already has friend 3 and some runs.
  await ask(3, "add", { code: (await ask(9, "invite")).code });
  await ask(9, "play", { play: { ...play, score: 50000, seconds: 10 } });
  const moved = await ask(9, "move", { from: key(1) });
  assert.equal(moved.friends.length, 2);
  const [two, three] = [await ask(2, "read"), await ask(3, "read")];
  for (const list of [two, three]) {
    assert.equal(list.friends.length, 1, "The old name is gone and the account is there once");
    assert.equal(list.friends[0].name, moved.name);
    assert.equal(list.friends[0].best.coastline, 50000);
    assert.equal(list.friends[0].seconds.coastline, play.seconds + 10);
    assert.equal(list.friends[0].plays.length, 2);
  }
  assert.equal((await ask(4, "add", { code })).status, 404, "The old invite link has ended");
  assert.equal((await ask(1, "read")).code, null);
  assert.equal((await ask(9, "move", { from: key(9) })).status, 422);
  assert.equal((await ask(9, "move", { from: "x" })).status, 422);
  assert.equal((await ask(9, "move", { from: key(1) })).friends.length, 2, "Moving an empty list changes nothing");
  assert.ok(people.size >= 4);

  const kept = new Map([["botbento.arcade.friends.v1", key(1)], ["botbento.arcade.friends.v1.on", "1"]]);
  const storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) };
  let account = null;
  const friends = createFriends({ storage, base: "https://arcade.test", account: { current: () => account, scopedScoreKey: async () => key(9) },
    load: async (url, init) => { assert.equal(JSON.parse(init.body).from, key(1)); return Response.json({ name: "Jade Fox", code, friends: [] }); } });
  assert.equal(friends.waiting(), false, "Without an account there is nowhere to move them");
  account = { hasScoreSeed: true };
  assert.equal(friends.waiting(), true);
  await friends.move();
  assert.ok(!friends.waiting() && friends.on());
  assert.ok(!kept.has("botbento.arcade.friends.v1"));
});

test("a move that fails at any step loses nobody and counts nothing twice", async () => {
  let steps = Infinity;
  for (const late of [false, true]) for (let stop = 0; stop < steps; stop++) {
    let time = 1_800_000_000_000, at = 0;
    const { ask, call } = service(() => time);
    const { code } = await ask(1, "invite");
    for (const n of [2, 3, 4]) await ask(n, "add", { code });
    await ask(1, "play", { play });
    await ask(9, "invite");
    // Friend 4 ended it earlier, and this browser has not noticed yet.
    const [old, four] = (await Promise.all([1, 4].map(n => playerId(key(n), "friends")))).map(id => id.slice(0, 32));
    await call(four, { op: "unlink", id: old });
    const move = broken => friendRequest({ key: key(9), op: "move", from: key(1) }, async (id, message) => {
      const fails = broken && at++ === stop;
      if (fails && !late) throw new Error("busy");
      const answer = await call(id, message);
      if (fails) throw new Error("busy");
      return answer;
    }, games);
    const first = await move(true).catch(() => null);
    if (steps === Infinity && first && at <= stop) steps = stop;
    // The person looks at both lists and comes back later.
    for (let i = 0; i < 2; i++) { time += 61_000; await ask(1, "read"); await ask(9, "read"); }
    const { friends } = await move(false), where = `step ${stop}${late ? ", answer lost" : ""}`;
    assert.equal(friends.length, 2, where);
    for (const n of [2, 3]) {
      const { friends: [mine, ...more] } = await ask(n, "read");
      assert.equal(more.length, 0, where);
      assert.equal(mine.seconds.coastline, play.seconds, where);
      assert.equal(mine.plays.length, 1, where);
    }
    assert.deepEqual((await ask(4, "read")).friends, [], "Someone who left is not brought back");
    assert.equal((await ask(1, "read")).code, null, where);
  }
  assert.ok(steps > 12 && steps < 60);
});
