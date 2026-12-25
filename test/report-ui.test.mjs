import test from "node:test";
import assert from "node:assert/strict";
import { installErrorBuffer, readDraft, sanitizeContext, sendReport } from "../src/report-ui.js";
import { gamePage, library, showcase } from "../src/views.js";

const report = {
  game: "blockzero", source: "ingame", category: "performance", message: "Drops frames on the bridge.",
  tags: ["low-fps", "visual-glitch"],
  context: {
    route: "/blockzero.html?room=private#party=hidden", viewport: "390x844", version: "abc123",
    mode: "live", difficulty: "standard", fps: 24.3, ua: "Mozilla/5.0 (private) Chrome/141.2.3 Safari/537.36",
    errors: ["Failed texture?party=private", "Shader #party=hidden", "Error at name@example.org"],
    account: "private", room: "secret",
  },
};
const expected = {
  route: "/blockzero.html", viewport: "390x844", version: "abc123", mode: "live", difficulty: "standard",
  fps: 24, ua: "Chrome/141", errors: ["Failed texture", "Shader", "Error at [removed]"],
};
const storage = () => {
  const map = new Map();
  return { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
};

test("technical details allow only the listed fields and omit queries, hashes, accounts and device identifiers", () => {
  assert.deepEqual(sanitizeContext(report.context), expected);
  assert.deepEqual(sanitizeContext({
    route: "https://user@host/?party=hidden", viewport: ["320x568"], mode: "party=hidden", fps: NaN,
    difficulty: "easy#secret", ua: "unknown private device", version: "email@example.org", errors: {},
  }), { route: "/", viewport: "", version: "", mode: "page", difficulty: "", fps: null, ua: "", errors: [] });
  for (const ua of ["Version/18.3 Mobile/123 Safari/604.1", "Mozilla/5.0 Firefox/150.3", "Chrome/140.0 Edg/139.2"]) {
    const preview = sanitizeContext({ ua });
    assert.match(preview.ua, /^(Safari\/18|Firefox\/150|Edg\/139)$/);
    assert.deepEqual(sanitizeContext(preview), preview);
  }
});

test("error and rejection summaries strip credentials before storage and never include stacks", () => {
  const win = new EventTarget(), read = installErrorBuffer(win);
  const lines = [
    "Fetch https://site.test/game?room=private#party=private", "Crash #party=private",
    "Invalid access_token=private", "Rejected Authorization: Bearer private",
    "Player me+test@example.org failed", "Unknown eyJhbGciOi.eyJtest.private",
    "Error 0123456789abcdef0123456789abcdef", "Oops\n    at /private",
  ];
  for (const message of lines) win.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: new Error(message) }));
  assert.equal(read().length, 8);
  assert.doesNotMatch(JSON.stringify(read()), /private|@|example|token|party|room|012345|eyJ|Bearer|https?:|[?#]/i);
  assert.deepEqual(sanitizeContext({ errors: lines }).errors, read());
});

test("one passive buffer per window returns isolated snapshots of at most eight bounded lines", () => {
  const win = new EventTarget(), listen = win.addEventListener.bind(win);
  let count = 0;
  win.addEventListener = (name, fn, opts) => { count++; assert.equal(opts.passive, true); listen(name, fn, opts); };
  const read = installErrorBuffer(win);
  assert.equal(installErrorBuffer(win), read);
  assert.equal(count, 2);
  for (let n = 0; n < 12; n++) {
    const e = n % 2 ? Object.assign(new Event("error"), { message: "Issue " + n }) :
      Object.assign(new Event("unhandledrejection"), { reason: "Issue " + n });
    assert.equal(win.dispatchEvent(e), true);
  }
  assert.deepEqual(read(), Array.from({ length: 8 }, (_, i) => "Issue " + (i + 4)));
  read().pop();
  assert.equal(read().length, 8);
  win.dispatchEvent(Object.assign(new Event("error"), { message: "word ".repeat(100) }));
  assert.equal(read().at(-1).length, 180);
  assert.deepEqual(installErrorBuffer(new EventTarget())(), []);
  assert.deepEqual(sanitizeContext({ errors: Array(12).fill("error") }).errors, Array(8).fill("error"));
});

test("report POST omits credentials and referrer, sends exactly the preview and clears a successfully retried draft", async t => {
  const store = storage();
  await sendReport(report, null, store);
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, id: "R-15" }, { status: 201 }));
  const result = await sendReport({ ...report, user: "private" }, "https://service.test", store);
  assert.deepEqual(result, { id: "R-15" });
  const [url, init] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://service.test/v1/reports");
  assert.equal(init.method, "POST");
  assert.deepEqual(init.headers, { "Content-Type": "application/json" });
  assert.equal(init.credentials, "omit");
  assert.equal(init.referrerPolicy, "no-referrer");
  assert.deepEqual(JSON.parse(init.body), { ...report, context: expected });
  assert.equal(readDraft(store, report.game, report.source), undefined);
});

test("offline, unavailable and malformed responses keep a per-game draft without technical info", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw Error("offline"); });
  for (const response of [null, "offline", new Response("", { status: 503 }), Response.json({ ok: true }, { status: 201 })]) {
    const store = storage();
    if (response instanceof Response) fetch.mock.mockImplementation(async () => response);
    assert.deepEqual(await sendReport(report, response ? "https://service.test" : null, store), { saved: true });
    const { game, source, category, message, tags } = report;
    assert.deepEqual(readDraft(store, game, source), { category, message, tags });
    assert.equal(readDraft(store, game, "game-page"), undefined);
    assert.equal(readDraft(store, "coastline", source), undefined);
  }
  assert.equal(fetch.mock.callCount(), 3);
  const blocked = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  assert.equal(readDraft(blocked, "blockzero", "ingame"), undefined);
  assert.deepEqual(await sendReport(report, null, blocked), { saved: false });
});

test("every printed game page has a hero flag and about link, including Lantern Atlas", () => {
  for (const game of library) {
    const page = gamePage(game), marker = 'data-report="' + game.id + '"';
    const hero = page.match(/<section class="hero stage"[^]*?<\/section>/)[0];
    const about = page.match(/<section id="about">[^]*?<\/section>/)[0];
    assert.ok(hero.includes(marker) && hero.includes('title="Report"'), game.id);
    assert.ok(about.includes(marker) && about.includes("Send a quick report"), game.id);
  }
});

test("public and private in-development cards offer a flag even without a playable build", () => {
  for (const id of ["fursan", "next-game"]) {
    const card = showcase({ id, title: 'My "project"', repoVisibility: id === "fursan" ? "private" : "public" });
    assert.ok(card.includes('data-report="' + id + '"'));
    assert.match(card, /aria-label="Report an issue or idea for My &quot;project&quot;"/);
  }
});
