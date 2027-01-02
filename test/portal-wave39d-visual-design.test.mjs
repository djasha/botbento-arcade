// Wave 39D: the home page and the game pages after their visual pass.
// The browser half drives Chrome over its DevTools protocol (no packages), on
// the CPU, against dist/. It opens the real address and answers every request
// from here, through the Worker and its own policy, so nothing leaves the
// machine and a refused or missing file shows up as an error.
// Run `npm run build` first. WAVE39D_SHOTS=<folder> also captures the pages.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { featured, titles } from "../src/catalog.js";
import { notes } from "../src/notes.js";
import { sanitizeExternal } from "../src/releases.js";
import { allGames, connectTile, filteredGames, gameChips, gamePage, homePage, library, reel, showcase, spotlight } from "../src/views.js";
import { serveSite, siteOrigin } from "../worker/site.js";
import { collectFeed } from "../worker/social.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const all = (text, pattern) => [...text.matchAll(pattern)].map(m => m[1]);

// ---------------------------------------------------------------- Node only

test("the reel shows five covers, always with the one on stage", () => {
  const starts = new Set();
  for (const g of library) {
    const html = reel(g), ids = all(html, /data-feature="([a-z]+)"/g), on = all(html, /data-feature="([a-z]+)" aria-current="true"/g);
    assert.equal(ids.length, 5, g.id);
    assert.deepEqual(on, [g.id]);
    assert.equal(html.match(/aria-label="Show /g).length, 5);
    starts.add(ids[0]);
    for (const id of ids) assert.ok(existsSync(join(root, "public/covers/compact", id + ".webp")), id);
  }
  // It turns in steps of five, so a press on a cover rarely moves the others.
  assert.equal(starts.size, Math.ceil(library.length / 5));
  assert.ok(homePage().includes(reel(featured)), "the build prints it");
});

test("every hook of the home page is still in place", () => {
  const html = homePage();
  for (const id of ["games", "previous", "next", "account-tile", "party", "activity", "recent", "scores", "medals", "library", "library-title",
    "game-filters", "game-rail", "updates", "updates-title", "models", "models-title", "asset-filters", "asset-grid", "make-remix", "account-slot", "connect-help", "hero-multi"])
    assert.equal(html.split(`id="${id}"`).length, 2, id);
  for (const hook of ['class="brand" href="./"', 'src="./brand.svg"', 'href="./library.html"', 'href="./#library"', "data-find", "data-connect", "data-all-scores", "data-all-medals",
    'data-seg="me"', 'data-seg="friends"', 'data-seg="all"', 'aria-label="Whose games"', 'aria-label="Filter games"', 'aria-label="Filter models"', 'aria-live="polite"'])
    assert.ok(html.includes(hook), hook);
  assert.deepEqual(all(html, /<section id="([a-z]+)"/g), ["games", "activity", "library", "updates", "models"], "the order of the sections");
  assert.match(connectTile(), /role="status">Connect BotBento[^]*data-connect>Connect BotBento</);
  assert.match(connectTile("Offline <now>"), /role="status">Offline &lt;now&gt;<[^]*data-connect>Try again</);
  const card = showcase({ id: "demo", title: "Demo", repoVisibility: "private" });
  for (const hook of ["data-share", 'data-report="demo"', 'data-fav="showcase:demo"', "data-changelog"]) assert.ok(card.includes(hook), hook);
});

test("labels name the genre and only the ways a game can really be played", () => {
  for (const g of titles) {
    const label = spotlight(g).split("<h1>")[0], page = gamePage(g).split("<h1>")[0].split('class="genre"')[1];
    for (const text of [label, page]) {
      assert.ok(text.includes(g.genre.replaceAll("&", "&amp;")), g.id);
      assert.equal(text.includes(">Online<"), g.id !== "lantern", g.id);
      assert.equal(/>2P (?:Co-Op|Versus)</.test(text), Boolean(g.coop), g.id);
      assert.doesNotMatch(text.replace(/<[^>]*>/g, ""), /[a-z]Online/, "a space between two labels");
    }
  }
  assert.match(spotlight(featured, 3200), /Your best 3,200/);
});

test("a long history folds after five updates and keeps every one on the page", () => {
  for (const g of titles) {
    const html = gamePage(g).split('id="updates"')[1].split("</section>")[0], log = notes[g.id];
    assert.equal(all(html, /<li><time datetime="([^"]+)"/g).length, log.length, g.id);
    const open = html.split("<details")[0].match(/<li>/g).length;
    assert.equal(open, log.length > 7 ? 5 : log.length, g.id);
    assert.equal(html.includes(`<summary>${log.length - 5} earlier updates</summary>`), log.length > 7, g.id);
  }
});

test("movement waits for a pointer and for people who have not turned it off", () => {
  const css = readFileSync(join(root, "src/site.css"), "utf8");
  const moving = css.slice(css.indexOf("@media(hover:hover) and (prefers-reduced-motion:no-preference)"));
  assert.ok(moving.startsWith("@media") && moving.slice(0, moving.indexOf("\n}")).includes(".game:hover{transform"));
  assert.equal(css.split(moving.slice(0, moving.indexOf("\n}"))).join("").match(/:hover[^{]*\{transform/), null, "no lift outside it");
});

// ---------------------------------------------------------------- the browser

const dist = join(root, "dist");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const built = existsSync(join(dist, "games/blockzero.html")) && readFileSync(join(dist, "index.html"), "utf8").includes('id="hero-reel"');
const shots = process.env.WAVE39D_SHOTS && resolve(process.env.WAVE39D_SHOTS);
const sizes = [[1920, 1080], [1280, 720], [390, 844], [320, 568], [640, 320]];
const games = new Set(titles.map(g => g.id));

const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", webp: "image/webp", avif: "image/avif", woff2: "font/woff2" };
const load = async url => {
  const name = url.slice(url.indexOf("botbento-arcade/") + "botbento-arcade/".length), file = join(dist, name);
  if (!existsSync(file)) return new Response("", { status: 404 });
  return new Response(readFileSync(file), { headers: { "content-type": types[name.split(".").pop()] ?? "application/octet-stream" } });
};
const json = value => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
/** What the live address would answer. The boards are open until a test fills them. */
async function answer({ url, method }, board) {
  const { origin, pathname } = new URL(url);
  if (origin !== siteOrigin) return null;
  if (pathname === "/v1/feed") return json(await collectFeed([...games], async (game, level) => board?.(game, level) ?? null));
  if (pathname.startsWith("/v1/board/")) return json({ rows: [] });
  return serveSite(new Request(url, { method }), games, load);
}

async function browser() {
  const profile = mkdtempSync(join(tmpdir(), "wave39d-chrome-"));
  const child = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile,
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--disable-gpu-compositing", "--hide-scrollbars",
    "--host-resolver-rules=MAP * ~NOTFOUND",
    // A machine without a mouse would hide every pointer style. Phones below still report touch.
    "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4", "--no-first-run", "--no-default-browser-check", "about:blank"],
  { env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" }, stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((done, fail) => {
    let text = "";
    child.stderr.on("data", data => {
      const found = /DevTools listening on (ws:\S+)/.exec(text += data);
      if (found) done(found[1]);
    });
    child.once("exit", code => fail(Error("Chrome exited " + code + "\n" + text)));
  });
  const socket = new WebSocket(address);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  let sequence = 0;
  const waiting = new Map(), listeners = new Set();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach(listen => listen(message));
    const job = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) job.fail(Error(job.method + ": " + message.error.message));
    else job.done(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    waiting.set(++sequence, { method, done, fail });
    socket.send(JSON.stringify({ id: sequence, method, params, sessionId }));
  });
  async function close() {
    const gone = new Promise(done => child.once("exit", done));
    await send("Browser.close").catch(() => child.kill());
    await gone;
    socket.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return { send, listeners, close };
}

// Helpers the page keeps: what sticks out sideways, and whether a press would land.
const helpers = `
  window.sideways = () => {
    const width = innerWidth, out = [];
    for (const el of document.querySelectorAll("body *")) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || (box.right <= width + .5 && box.left >= -.5)) continue;
      let held = false;
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) if (getComputedStyle(up).overflowX !== "visible") { held = true; break; }
      if (!held && getComputedStyle(el).position !== "fixed") out.push(el.tagName + "." + el.getAttribute("class") + " " + Math.round(box.left) + "–" + Math.round(box.right));
    }
    return { page: document.documentElement.scrollWidth - width, out };
  };
  window.lands = (el, move = true) => {
    if (typeof el === "string") el = document.querySelector(el);
    if (move) el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const box = el.getBoundingClientRect(), at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return Boolean(at && el.contains(at));
  };
  window.near = () => Promise.all([...document.images].filter(img => {
    const box = img.getBoundingClientRect();
    return box.width && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  }).map(img => Promise.race([img.decode().catch(() => {}), new Promise(done => setTimeout(done, 4000))])));
`;

async function open(chromium, path, [width, height], { board, calm = false } = {}) {
  const { browserContextId } = await chromium.send("Target.createBrowserContext");
  const { targetId } = await chromium.send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await chromium.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => chromium.send(method, params, sessionId), errors = [];
  const listen = async ({ sessionId: from, method, params }) => {
    if (from !== sessionId) return;
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Runtime.consoleAPICalled" && ["error", "assert", "warning"].includes(params.type)) errors.push(params.args.map(a => a.description ?? a.value).join(" "));
    if (method === "Log.entryAdded" && params.entry.level === "error") errors.push(params.entry.text + " " + (params.entry.url ?? ""));
    if (method === "Network.responseReceived" && params.response.status >= 400) errors.push(params.response.status + " " + params.response.url);
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params, found = await answer(request, board);
    if (!found) errors.push("another host: " + request.url);
    await (found ? send("Fetch.fulfillRequest", { requestId, responseCode: found.status, responseHeaders: [...found.headers].map(([name, value]) => ({ name, value })),
      body: Buffer.from(await found.arrayBuffer()).toString("base64") }) : send("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" })).catch(() => {});
  };
  chromium.listeners.add(listen);
  for (const domain of ["Page", "Runtime", "Log", "Network"]) await send(domain + ".enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: helpers });
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 800 });
  if (width < 800) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  if (calm) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const run = async code => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async (code, what = code) => {
    for (const end = Date.now() + 20_000; Date.now() < end; await sleep(40)) if (await run(code)) return;
    throw Error("Timed out waiting for " + what + "\n" + errors.join("\n"));
  };
  await send("Page.navigate", { url: siteOrigin + path });
  // The printed page is there at once. It is alive when the leaderboards have answered.
  await until(`document.readyState === "complete" && Boolean(document.querySelector(".top")) && !document.querySelector("#scores .ghost,#board .ghost")`, "the page to come alive");
  await run("document.fonts.ready.then(() => near())");
  const press = async (name, code, text) => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name, windowsVirtualKeyCode: code, text });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code });
  };
  const shoot = async file => {
    if (!shots) return;
    await sleep(1500); // the sign in the logo lights up once
    mkdirSync(shots, { recursive: true });
    const { data } = await send("Page.captureScreenshot", { format: "webp", quality: 90 });
    writeFileSync(join(shots, file), Buffer.from(data, "base64"));
  };
  const close = async () => { chromium.listeners.delete(listen); await chromium.send("Target.disposeBrowserContext", { browserContextId }); };
  return { send, run, until, press, shoot, errors, close };
}

const logo = `(async () => {
  const img = document.querySelector(".top .brand img");
  await img.decode();
  const box = img.getBoundingClientRect(), pad = document.createElement("canvas").getContext("2d");
  const copy = new Image();
  copy.src = img.src;
  await copy.decode();
  // A still copy shows the tube of the sign before it is lit. The mark is there from the start.
  pad.drawImage(copy, 0, 0, 372, 48);
  const pixels = pad.getImageData(0, 0, 48, 48).data;
  let lime = 0, dark = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] > 200 && pixels[i] > 180 && pixels[i + 1] > 230 && pixels[i + 2] < 60) lime++;
    else if (pixels[i + 3] < 60 || pixels[i] + pixels[i + 1] < 120) dark++;
  }
  return { src: new URL(img.src).pathname, natural: [img.naturalWidth, img.naturalHeight], ratio: box.width / box.height, seen: lands(img, false), lime, dark };
})()`;

async function common(page, name) {
  // While tiles glide to a new place the browser shows a picture of the page, which takes no press.
  await page.until(`lands(".top .brand img", false)`, name + " to settle");
  const mark = await page.run(logo);
  assert.equal(mark.src, "/brand.svg", name);
  assert.deepEqual(mark.natural, [372, 48], name);
  assert.ok(Math.abs(mark.ratio - 372 / 48) < .05 && mark.seen, name + " logo " + JSON.stringify(mark));
  assert.ok(mark.lime > 500 && mark.dark > 100, name + " the mark and its eyes are drawn " + JSON.stringify(mark));
  const wide = await page.run("sideways()");
  assert.deepEqual(wide, { page: 0, out: [] }, name);
  // Before any scrolling, Play is on the screen with nothing on top of it.
  assert.equal(await page.run(`scrollTo(0, 0), document.querySelector(".hero .bright").getBoundingClientRect().bottom <= innerHeight && lands(".hero .bright", false)`), true, name + " Play is in reach");
}

test("the built home and game pages at every size", { skip: !chrome ? "no Chrome" : !built ? "run npm run build" : false, timeout: 240_000 }, async t => {
  const chromium = await browser();
  t.after(() => chromium.close());
  const catalog = JSON.parse(readFileSync(join(dist, "releases/catalog.json"), "utf8"));
  const list = allGames(catalog.external.map(sanitizeExternal));
  assert.equal(readFileSync(join(dist, "brand.svg"), "utf8"), readFileSync(join(root, "public/brand.svg"), "utf8"));
  assert.match(readFileSync(join(dist, "brand.svg"), "utf8"), /official mark\. Its eyes are a D-pad and a button here/);

  for (const size of sizes) await t.test("home at " + size.join("×"), async () => {
    const page = await open(chromium, "/", size), name = "home " + size.join("×");
    await common(page, name);
    if (size[0] === 1920) {
      await page.shoot("portal-home-desktop-1920.webp");
      await page.run(`document.querySelector("#library").scrollIntoView({ block: "start", behavior: "instant" }), new Promise(done => setTimeout(done, 300)).then(() => near())`);
      await page.shoot("portal-home-catalog-1920.webp");
    }
    if (size[0] === 390) await page.shoot("portal-home-mobile-390.webp");

    // Every card: its page, its play button and its star each take their own press.
    const cards = await page.run(`[...document.querySelectorAll("#game-rail .game")].map(card => {
      const go = card.querySelector(".go"), star = card.querySelector(".tool"), name = card.querySelector(".game-name");
      const box = card.getBoundingClientRect(), text = name.getBoundingClientRect();
      return { id: card.dataset.game, page: lands(card.querySelector(".game-name b")), go: !go.checkVisibility() || lands(go), star: lands(star),
        fits: text.top >= box.top - .5 && text.bottom <= box.bottom + .5, clear: !card.querySelector(".capabilities") || card.querySelector(".capabilities").getBoundingClientRect().bottom <= text.top + .5 };
    })`);
    assert.equal(cards.length, list.length, name);
    for (const card of cards) assert.deepEqual(card, { id: card.id, page: true, go: true, star: true, fits: true, clear: true }, name);

    // Every filter: what it shows, what it is called, and where the keyboard is left.
    for (const [key, label] of gameChips(0)) {
      const wanted = filteredGames(list, key, new Set()).map(g => g.id);
      // The tiles of the last filter glide to their places first.
      await page.until(`lands('#game-filters [data-filter="${key}"]')`, label + " to take a press");
      await page.run(`document.querySelector('#game-filters [data-filter="${key}"]').click()`);
      await page.until(`document.querySelector("#library-title").textContent === ${JSON.stringify(key === "coop" ? "Co-Op & 2P" : key === "all" ? "All games" : label)}`, label);
      const now = await page.run(`({ ids: [...document.querySelectorAll("#game-rail .game")].map(c => c.dataset.game), on: [...document.querySelectorAll('#game-filters [aria-pressed="true"]')].map(b => b.dataset.filter),
        count: document.querySelector('#game-filters [aria-pressed="true"] span')?.textContent ?? "0", focus: document.activeElement.dataset.filter, wide: sideways() })`);
      assert.deepEqual(now, { ids: wanted, on: [key], count: String(wanted.length), focus: key, wide: { page: 0, out: [] } }, name + " " + key);
    }
    await page.run(`document.querySelector(".empty-filter button").click()`);
    await page.until(`document.querySelectorAll("#game-rail .game").length === ${list.length}`, "all games again");

    // Block Zero on stage, by the arrows.
    await page.run(`(async () => { for (let i = 0; i < ${library.length} && document.querySelector(".hero h1").textContent !== "Block Zero"; i++) document.querySelector("#next").click(); })()`);
    await page.until(`document.querySelectorAll(".art img").length === 1 && document.querySelector(".vista").dataset.game === "blockzero" && document.querySelector(".vista").naturalWidth > 0`, "its picture");
    assert.deepEqual(await page.run(`({ play: document.querySelector(".hero .bright").getAttribute("href"), page: document.querySelector(".hero [data-game-link]").getAttribute("href"), on: document.querySelector("#hero-reel [aria-current]").dataset.feature })`),
      { play: "./blockzero.html", page: "./games/blockzero", on: "blockzero" }, name);
    await common(page, name + " with Block Zero");
    assert.deepEqual(page.errors, [], name);
    await page.close();
  });

  for (const size of sizes) await t.test("Block Zero at " + size.join("×"), async () => {
    const page = await open(chromium, "/games/blockzero.html", size), name = "game " + size.join("×");
    assert.equal(await page.run("location.pathname"), "/games/blockzero", "one address");
    await common(page, name);
    if (size[0] === 1920) await page.shoot("portal-game-detail-1920.webp");
    for (const what of ["[data-together]", ".hero [data-fav]", ".hero [data-share]", ".hero [data-report]", "[data-shot='0']", "#board [data-seg=expert]", ".earlier summary", "[data-remix]", ".crumbs [rel=next]"])
      assert.equal(await page.run(`lands(${JSON.stringify(what)})`), true, name + " " + what);
    // The words on stage never touch the buttons around them.
    assert.deepEqual(await page.run(`(() => {
      const boxes = [...document.querySelectorAll(".hero .tag,.hero h1,.hero h1+p,.hero .actions>*")].map(el => [el.textContent.trim() || el.getAttribute("aria-label"), el.getBoundingClientRect()]), hits = [];
      boxes.forEach(([a, p], i) => boxes.slice(i + 1).forEach(([b, q]) => { if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) hits.push(a + " / " + b); }));
      return hits;
    })()`), [], name);
    const folded = await page.run(`document.documentElement.scrollHeight`);
    await page.run(`document.querySelector(".earlier summary").focus()`);
    await page.press("Enter", 13, "\r");
    await page.until(`document.querySelector(".earlier").open`, "the older updates");
    assert.equal(await page.run(`[...document.querySelectorAll("#updates .log li")].filter(li => li.checkVisibility()).length`), notes.blockzero.length, name);
    assert.ok(await page.run("document.documentElement.scrollHeight") > folded + 2000, name + " the fold saves the scrolling");
    assert.deepEqual(await page.run("sideways()"), { page: 0, out: [] }, name);
    assert.deepEqual(page.errors, [], name);
    await page.close();
  });

  await t.test("the reel, the keyboard and the pointer", async () => {
    const page = await open(chromium, "/", [1280, 720]);
    const gap = await page.run(`document.querySelector("#hero-reel").getBoundingClientRect().left - document.querySelector(".hero .actions").lastElementChild.getBoundingClientRect().right`);
    assert.ok(gap >= 12, "the covers keep clear of the buttons, " + gap);
    const second = await page.run(`(() => { const b = document.querySelectorAll("#hero-reel button")[1]; b.focus(); return b.dataset.feature; })()`);
    await page.press("Enter", 13, "\r");
    await page.until(`document.querySelector(".hero h1").textContent === ${JSON.stringify(library.find(g => g.id === second).title)}`, "the second game");
    assert.equal(await page.run(`document.activeElement.dataset.feature === "${second}" && document.activeElement.getAttribute("aria-current")`), "true", "the focus stays");
    assert.equal(await page.run(`getComputedStyle(document.activeElement).outlineStyle`), "solid", "and shows");

    // A card answers the pointer. Its play button brightens first, and turns lime only under it.
    const colour = sel => page.run(`getComputedStyle(document.querySelector('[data-game=turbokart] ${sel}')).backgroundColor`);
    const point = async sel => {
      const at = await page.run(`(() => { lands('[data-game=turbokart] .game-open'); const b = document.querySelector('[data-game=turbokart] ${sel}').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
      await sleep(400);
    };
    await point(".game-name b");
    assert.equal(await colour(".go"), "rgb(243, 238, 227)");
    assert.notEqual(await page.run(`getComputedStyle(document.querySelector('[data-game=turbokart]')).transform`), "none");
    await point(".go");
    assert.equal(await colour(".go"), "rgb(204, 255, 0)");

    await page.run(`document.querySelector('[data-game=turbokart] .tool').click()`);
    assert.equal(await page.run(`document.querySelector('[data-game=turbokart] .tool').getAttribute("aria-pressed")`), "true");
    assert.equal(await page.run(`document.querySelector('[data-filter=fav] span').textContent`), "1");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await t.test("with reduced motion nothing lifts or fades", async () => {
    const page = await open(chromium, "/", [1280, 720], { calm: true });
    const at = await page.run(`(() => { lands('[data-game=turbokart] .game-open'); const b = document.querySelector('[data-game=turbokart] .game-open').getBoundingClientRect(); return [b.x + 40, b.y + b.height / 2]; })()`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
    assert.deepEqual(await page.run(`(() => { const card = document.querySelector('[data-game=turbokart]'), css = el => getComputedStyle(el); return [card.matches(":hover"), css(card).transform, css(card.querySelector("img")).transform, parseFloat(css(card.querySelector("img")).transitionDuration) < .001]; })()`),
      [true, "none", "none", true]);
    await page.run(`document.querySelector("#next").click()`);
    await page.until(`document.querySelectorAll(".art img").length === 1 && document.querySelector(".vista").dataset.game !== "${featured.id}"`, "the next picture");
    assert.deepEqual(page.errors, []);
    await page.close();
  });

  await t.test("full scoreboards stay inside their panels", async () => {
    const now = Date.now();
    const board = (game, level) => ({ top: { name: "A player with a very long name", score: 12_345_678, at: now - 9e5 }, players: 40,
      recent: [{ name: "A player with a very long name", score: 12_345_678, at: now - 9e5 }, { name: "Mia", score: 900, at: now - 6e5 }] });
    for (const size of [[1280, 720], [320, 568]]) {
      const page = await open(chromium, "/", size, { board });
      assert.deepEqual(await page.run(`[document.querySelectorAll("#recent .row").length, document.querySelectorAll("#scores .row").length]`), [5, 5]);
      assert.deepEqual(await page.run(`[...document.querySelectorAll("#activity .row>*")].map(el => [el.className || el.textContent, Math.round(el.getBoundingClientRect().right - el.closest(".panel").getBoundingClientRect().right)]).filter(([, past]) => past > 0)`), [], size.join("×"));
      assert.deepEqual(await page.run("sideways()"), { page: 0, out: [] });
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });
});
