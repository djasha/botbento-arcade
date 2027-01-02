// Wave 40C: the public asset library and the party lobby after their visual pass.
// The browser half drives Chrome over its DevTools protocol (no packages), on
// the CPU, against dist/. It opens the real address and answers every request
// from here, through the Worker and its own policy, so nothing leaves the
// machine. The party's socket ends in this file too, where the rules of the
// real party server decide what the page hears back.
// Run `npm run build` first. WAVE40C_SHOTS=<folder> also captures the pages,
// and only then are the library's thumbnails fetched from the sites that hold them.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { isPairGame, titles } from "../src/catalog.js";
import { prepare, previewSource } from "../src/library.js";
import { entryView, getGame, panelView } from "../src/party-view.js";
import { esc } from "../src/releases.js";
import { apply, snapshot, takeSeat } from "../worker/party.js";
import { serveSite, siteOrigin } from "../worker/site.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = path => readFileSync(join(root, path), "utf8");
const all = (text, pattern) => [...text.matchAll(pattern)].map(m => m[1]);
const games = new Set(titles.map(g => g.id));
const code = "a1b2c3d4".repeat(4), copied = "Invite link copied.";

// ---------------------------------------------------------------- Node only

/** A party by the server's own rules: names in the order they arrived, the first one the host. */
function party(names, { game = "blockzero", ready = [] } = {}) {
  const p = { game, round: 0, phase: "lobby", seats: [], host: 0 };
  const act = (n, action, more) => apply(p, n, { round: p.round, action, ...more }, games, 1);
  names.forEach((name, i) => {
    const n = takeSeat(p, "seat" + i);
    if (name) act(n, "name", { name });
    if (ready.includes(name)) act(n, "ready", { ready: true });
  });
  return { p, act };
}
const rows = html => all(html.split("<ul>")[1].split("</ul>")[0], /(<li[^]*?<\/li>)/g);
const words = html => html.replace(/<svg[^]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("the roster always has four rows and says who is who", () => {
  const { p } = party(["Nadia", "Mateo", "<Kenji>"], { ready: ["Mateo"] });
  p.seats[2].name = "<Kenji>";
  const mine = rows(panelView(snapshot(p, 1), "", false, ""));
  assert.deepEqual(mine.map(words), ["N Nadia You Host Ready", "M Mateo Ready", "&lt; &lt;Kenji&gt; Waiting", "+ Open seat Invite"]);
  assert.deepEqual(rows(panelView(snapshot(p, 2), "", false, "")).map(words).slice(0, 2), ["N Nadia Host Ready", "M Mateo You Ready"]);
  // Two kinds of pill, apart from the state at the end of the row. Only a ready row is lit.
  assert.deepEqual(all(mine[0], /class="pt-pill pt-(\w+)"/g), ["you", "host"]);
  assert.deepEqual(mine.map(row => /^<li class="pt-on"/.test(row)), [true, true, false, false]);
  assert.match(mine[1], /class="pt-state pt-ok">Ready</);
  assert.match(mine[2], /class="pt-state">Waiting</);
  p.seats[1].away = 1;
  assert.match(rows(panelView(snapshot(p, 1), "", false, ""))[1], /^<li class="pt-away">[^]*Reconnecting/);
  // The server seats no bots today. One that says so gets its own pill.
  const next = snapshot(p, 1);
  next.seats[2].bot = true;
  assert.match(rows(panelView(next, "", false, ""))[2], /class="pt-pill pt-bot">Bot</);
  for (const count of [1, 2, 3, 4]) {
    const list = rows(panelView(snapshot(party(["A", "B", "C", "D"].slice(0, count)).p, 1), "", false, ""));
    assert.equal(list.length, 4);
    // One open seat speaks. The others are there for the eye.
    assert.equal(list.filter(row => row.includes("pt-open") && !row.startsWith('<li class="pt-open" aria-hidden')).length, count < 4 ? 1 : 0);
  }
});

test("every state has one main action, next to Leave and the link", () => {
  const view = (p, you, note = "") => panelView(snapshot(p, you), "", false, note);
  const footer = html => html.split("<footer>")[1];
  const main = html => all(footer(html), /data-do="(\w+)" class="pt-main"/g);
  const alone = party(["Nadia"]).p, two = party(["Nadia", "Mateo"]).p, set = party(["Nadia", "Mateo"], { ready: ["Mateo"] }).p;
  const full = party(["A", "B", "C", "D"], { ready: ["B", "C", "D"] }).p;
  assert.deepEqual(main(view(alone, 1)), ["invite"]);
  assert.deepEqual(main(view(two, 1)), [], "the host waits");
  assert.match(footer(view(two, 1)), /data-do="launch" class="pt-wait" disabled aria-label="1 of 2 ready"/);
  assert.deepEqual(main(view(two, 2)), ["ready"]);
  assert.match(footer(view(set, 2)), /class="pt-undo" aria-label="Ready · Undo"/);
  assert.deepEqual(main(view(set, 1)), ["launch"]);
  assert.deepEqual(main(view(full, 1)), ["launch"]);
  for (const html of [view(alone, 1), view(two, 1), view(two, 2), view(set, 1)]) {
    assert.match(footer(html), /^<button data-do="leave" class="pt-leave"/);
    assert.match(footer(html), /data-do="copy" class="pt-copy" aria-label="Copy invite link"/);
  }
  assert.doesNotMatch(footer(view(full, 1)), /data-do="copy"/, "a full party has no seat to offer");
  assert.match(footer(view(two, 1, copied)), /class="pt-copy pt-done" aria-label="Invite link copied"[^]*Link copied</);
  // A game for two with three people: the host is sent to the games, a guest hears why.
  const pair = titles.find(g => isPairGame(g.id)).id, three = party(["A", "B", "C"], { game: pair }).p;
  assert.deepEqual(main(view(three, 1)), ["pick"]);
  assert.doesNotMatch(view(three, 1), /data-do="launch"/);
  assert.match(view(three, 2), /2 players only\. The host can switch games\./);
});

test("the showcase names the game, and no view holds a form", () => {
  const { p } = party(["Nadia", "Mateo"]);
  for (const g of titles) {
    p.game = g.id;
    const html = panelView(snapshot(p, 1), "", false, "");
    assert.ok(html.includes("<h2>" + esc(g.title) + "</h2><p>" + esc(g.intro) + "</p>"), g.id);
    assert.match(html, /class="pt-switch" aria-label="Switch game"/);
    assert.doesNotMatch(panelView(snapshot(p, 2), "", false, ""), /data-do="pick"/, "only the host switches");
    assert.ok(all(html, /src="\.\/(covers\/[^"]+)"/g).every(file => existsSync(join(root, "public", file))), g.id);
  }
  // BotBento shows the party in a frame that may not submit forms.
  const views = ["", "name", "games"].map(screen => panelView(snapshot(p, 1), screen, false, ""));
  for (const status of ["creating", "connecting", "offline", "retry", "expired", "full", "elsewhere", "left", "unavailable", "welcome", "create"])
    views.push(entryView(getGame("blockzero"), status, false), entryView(getGame("blockzero"), status, true));
  for (const html of views) assert.doesNotMatch(html, /<form|type="submit"|undefined|\[object/);
});

test("movement is only for people who have not turned it off", () => {
  for (const file of ["src/library.css", "src/party.css"]) {
    const css = read(file).replace(/\/\*[^]*?\*\//g, "");
    // Take out every block that asks first. Nothing outside may move on hover or press.
    let rest = css;
    for (let at; (at = rest.search(/@media[^{]*prefers-reduced-motion:no-preference/)) >= 0;) {
      let end = rest.indexOf("{", at) + 1;
      for (let depth = 1; depth; end++) depth += { "{": 1, "}": -1 }[rest[end]] ?? 0;
      rest = rest.slice(0, at) + rest.slice(end);
    }
    assert.notEqual(rest, css, file);
    assert.doesNotMatch(rest, /:(?:hover|active)[^{}]*\{[^}]*(?:transform|scale|translate):/, file);
    assert.match(css, /prefers-reduced-motion:reduce/, file);
    assert.match(css, /#0a0c0f/i, file + " stands on the Arcade's obsidian");
    assert.match(css, /--acid:#cf0|#cf0|#ccff00/i, file);
  }
});

// ---------------------------------------------------------------- the browser

const dist = join(root, "dist");
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const built = existsSync(join(dist, "library.html")) && existsSync(join(dist, "blockzero.html"));
const skip = !chrome ? "no Chrome" : !built ? "run npm run build" : false;
const shots = process.env.WAVE40C_SHOTS && resolve(process.env.WAVE40C_SHOTS);
const sizes = [[1920, 1080], [1280, 720], [390, 844], [320, 568], [844, 390], [568, 320]];
// The sites whose pictures the library may show.
const pictures = new Set(["https://media.sketchfab.com", "https://cdn.polyhaven.com"]);
const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="288"><rect width="512" height="288" fill="#59606b"/><circle cx="256" cy="144" r="90" fill="#c8b18a"/></svg>';

const types = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", webp: "image/webp", avif: "image/avif", woff2: "font/woff2", glb: "model/gltf-binary" };
const load = async url => {
  const name = url.slice(url.indexOf("botbento-arcade/") + "botbento-arcade/".length), file = join(dist, name);
  if (!existsSync(file)) return new Response("", { status: 404 });
  return new Response(readFileSync(file), { headers: { "content-type": types[name.split(".").pop()] ?? "application/octet-stream" } });
};
async function answer({ url, method }) {
  const { origin } = new URL(url);
  if (pictures.has(origin)) return new Response(picture, { headers: { "content-type": "image/svg+xml" } });
  return origin === siteOrigin ? serveSite(new Request(url, { method }), games, load) : null;
}

async function browser() {
  const profile = mkdtempSync(join(tmpdir(), "wave40c-chrome-"));
  const child = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile,
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--disable-gpu-compositing", "--hide-scrollbars",
    ...shots ? [] : ["--host-resolver-rules=MAP * ~NOTFOUND"],
    // A machine without a mouse would hide every pointer style. Phones below still report touch.
    "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4", "--no-first-run", "--no-default-browser-check", "about:blank"],
  { env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" }, stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((done, fail) => {
    let text = "";
    child.stderr.on("data", data => {
      const found = /DevTools listening on (ws:\S+)/.exec(text += data);
      if (found) done(found[1]);
    });
    child.once("exit", status => fail(Error("Chrome exited " + status + "\n" + text)));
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
    // Chrome may be gone before it answers, so wait for its end and not for the answer.
    send("Browser.close").catch(() => child.kill());
    await gone;
    socket.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
  return { send, listeners, close };
}

// What the page keeps for these tests. `root` is the document to look at, the frame's when there is one.
const helpers = `
  // The part of a box that is really on show: a scrolling row cuts off what runs past it.
  const shown = el => {
    let { left, top, right, bottom } = el.getBoundingClientRect();
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      if (getComputedStyle(up).overflow === "visible") continue;
      const box = up.getBoundingClientRect();
      left = Math.max(left, box.left); top = Math.max(top, box.top); right = Math.min(right, box.right); bottom = Math.min(bottom, box.bottom);
    }
    return { left, top, right, bottom };
  };
  const named = el => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + " " + JSON.stringify((el.getAttribute("aria-label") || el.textContent).trim().slice(0, 30));
  window.sideways = () => {
    const width = innerWidth, out = [];
    for (const el of document.querySelectorAll("body *")) {
      const box = shown(el);
      if (box.right - box.left > 0 && box.bottom - box.top > 0 && (box.right > width + .5 || box.left < -.5) && !el.closest(".lib-offscreen,.pt-aura,svg")) out.push(named(el));
    }
    const panel = document.querySelector("#party-panel");
    return { page: Math.max(document.documentElement.scrollWidth - width, panel ? panel.scrollWidth - panel.clientWidth : 0), out };
  };
  // Pairs that cover each other though neither holds the other.
  window.overlaps = (selector, within = document) => {
    const boxes = [...within.querySelectorAll(selector)].filter(el => el.checkVisibility({ visibilityProperty: true })).map(el => [el, shown(el)])
      .filter(([, box]) => box.right - box.left > 1 && box.bottom - box.top > 1), hits = [];
    boxes.forEach(([a, p], i) => boxes.slice(i + 1).forEach(([b, q]) => {
      if (!a.contains(b) && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) hits.push(named(a) + " / " + named(b));
    }));
    return hits;
  };
  // Words cut off inside their own button or label. Names may end in an ellipsis.
  window.cut = (selector, within = document) => [...within.querySelectorAll(selector)].filter(el => el.checkVisibility() && el.clientWidth &&
    (el.scrollWidth > el.clientWidth + 1 || (getComputedStyle(el).overflow !== "visible" && el.scrollHeight > el.clientHeight + 2))).map(named);
  window.lands = (el, move = true) => {
    if (typeof el === "string") el = document.querySelector(el);
    if (move) el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const box = el.getBoundingClientRect(), at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return Boolean(at && el.contains(at));
  };
  window.contrast = el => {
    const light = text => { const c = text.match(/[\\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
    const { color, backgroundColor } = getComputedStyle(el), [a, b] = [light(color), light(backgroundColor)].sort((x, y) => y - x);
    return (a + .05) / (b + .05);
  };
  window.opened = [];
  window.open = (...args) => { opened.push(args.slice(0, 2)); return null; };
`;
// The party's socket, ending in this file. Any other socket is refused, as the pages need none.
const socket = `{
  const all = window.partySockets = [];
  window.WebSocket = class extends EventTarget {
    constructor(url, protocols) { super(); Object.assign(this, { url: String(url), readyState: 1, id: all.push(this) - 1 }); setTimeout(() => partyUp(JSON.stringify({ id: this.id, url: this.url, protocols })), 0); }
    send(data) { partyUp(JSON.stringify({ id: this.id, data })); }
    close() { this.readyState = 3; }
  };
  WebSocket.OPEN = 1;
}`;

/** One tab at one size. `room` is the party its socket finds; `frame` shows it the way BotBento does. */
async function open(chromium, path, [width, height], { room, calm = false, share = false, frame = false, ready } = {}) {
  const { browserContextId } = await chromium.send("Target.createBrowserContext");
  await chromium.send("Browser.grantPermissions", { browserContextId, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  const { targetId } = await chromium.send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await chromium.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => chromium.send(method, params, sessionId), errors = [], sent = [];
  const page = { send, errors, sent, you: 0 }, top = frame ? "frames[0]" : "window";
  const tell = message => run(`${top}.partySockets[${page.socket}].onmessage({ data: ${JSON.stringify(typeof message === "string" ? message : JSON.stringify(message))} })`);
  /** Send the party as it stands to the page, and wait until it is on the screen. */
  page.sync = async () => { await tell(snapshot(room, page.you)); await run("new Promise(done => requestAnimationFrame(() => done()))"); };
  const hear = async ({ id, url, protocols, data }) => {
    if (protocols) {
      assert.match(url, /^wss:\/\/arcade\.botbento\.com\/v1\/party$/);
      page.socket = id;
      page.you = takeSeat(room, "this page");
      await tell({ type: "welcome", code: protocols[1].startsWith("join.") ? protocols[1].slice(5) : code });
      return page.sync();
    }
    if (data === "ping") return tell("pong");
    const message = JSON.parse(data);
    sent.push(message);
    // A launch would load a whole game. Hearing it is enough here.
    if (message.action !== "launch" && apply(room, page.you, message, games, 1)) await page.sync();
  };
  const listen = async ({ sessionId: from, method, params }) => {
    if (from !== sessionId) return;
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Runtime.consoleAPICalled" && ["error", "assert", "warning"].includes(params.type)) errors.push(params.args.map(a => a.description ?? a.value).join(" "));
    if (method === "Log.entryAdded" && params.entry.level === "error") errors.push(params.entry.text + " " + (params.entry.url ?? ""));
    if (method === "Network.responseReceived" && params.response.status >= 400) errors.push(params.response.status + " " + params.response.url);
    if (method === "Runtime.bindingCalled" && params.name === "partyUp") await hear(JSON.parse(params.payload)).catch(error => errors.push(String(error)));
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    if (shots && pictures.has(new URL(request.url).origin)) return void send("Fetch.continueRequest", { requestId }).catch(() => {});
    const found = await answer(request);
    if (!found) errors.push("another host: " + request.url);
    await (found ? send("Fetch.fulfillRequest", { requestId, responseCode: found.status, responseHeaders: [...found.headers].map(([name, value]) => ({ name, value })),
      body: Buffer.from(await found.arrayBuffer()).toString("base64") }) : send("Fetch.failRequest", { requestId, errorReason: "ConnectionRefused" })).catch(() => {});
  };
  chromium.listeners.add(listen);
  for (const domain of ["Page", "Runtime", "Log", "Network"]) await send(domain + ".enable");
  await send("Runtime.addBinding", { name: "partyUp" });
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: helpers + (room ? socket : "") +
    (share ? `navigator.share = async data => { window.shared = data; };` : `Object.defineProperty(navigator, "share", { value: undefined });`) });
  const phone = width < 900;
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: phone });
  if (phone) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  if (calm) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  async function run(source) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: source, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  page.run = run;
  page.until = async (source, what = source) => {
    for (const end = Date.now() + 40_000; Date.now() < end; await sleep(40)) if (await run(source)) return;
    throw Error("Timed out waiting for " + what + "\n" + errors.join("\n"));
  };
  page.click = selector => run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); el.click(); })()`);
  page.press = async (key, keyCode, text) => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: keyCode, text });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: keyCode });
  };
  page.point = async selector => {
    const [x, y] = await run(`(() => { lands(${JSON.stringify(selector)}); const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  };
  page.shoot = async file => {
    if (!shots) return;
    await run(`document.fonts.ready.then(() => Promise.all([...document.images].filter(img => { const box = img.getBoundingClientRect(); return box.width && box.bottom > 0 && box.top < innerHeight; })
      .map(img => Promise.race([img.decode().catch(() => {}), new Promise(done => setTimeout(done, 15000))]))))`);
    await sleep(1600); // the sign in the logo lights up once
    mkdirSync(shots, { recursive: true });
    const { data } = await send("Page.captureScreenshot", { format: "webp", quality: 90 });
    writeFileSync(join(shots, file), Buffer.from(data, "base64"));
  };
  page.close = async () => { chromium.listeners.delete(listen); await chromium.send("Target.disposeBrowserContext", { browserContextId }); };
  await send("Page.navigate", { url: siteOrigin + path });
  await page.until(`document.readyState === "complete" && (${ready})`, path);
  await run("document.fonts.ready.then(() => 1)");
  return page;
}
const openLibrary = (chromium, query, size, options) => open(chromium, "/library" + query, size, { ready: `/ of /.test(document.getElementById("count")?.textContent)`, ...options });
const openParty = (chromium, size, options, hash = "#party") => open(chromium, "/blockzero.html" + hash, size, { ready: `document.querySelector("#party-panel [data-do=join]")`, ...options });

const clean = { page: 0, out: [] };

test("the built library", { skip, timeout: 240_000, concurrency: 3 }, async t => {
  const chromium = await browser();
  t.after(() => chromium.close());
  const catalog = JSON.parse(readFileSync(join(dist, "library/catalog.json"), "utf8")), assets = prepare(structuredClone(catalog.assets));
  const everything = "h1,h2,p,dt,dd,summary,a,button,input,select,.lib-corner>*,.lib-badge,#count,.lib-label:not(.lib-select *)";

  const jobs = sizes.map(size => t.test("storefront at " + size.join("×"), async () => {
    const page = await openLibrary(chromium, "", size), name = size.join("×");
    if (size[0] === 1920) await page.shoot("library-desktop-1920.webp");
    assert.deepEqual(await page.run("sideways()"), clean, name);
    assert.deepEqual(await page.run(`overlaps(${JSON.stringify(everything)})`), [], name);
    assert.deepEqual(await page.run(`cut(".lib-btn,.lib-toggle,.lib-quick-chip,.lib-back,.lib-corner>*,.lib-stats dt,.lib-stats dd,.lib-api a,h1")`), [], name);

    // The strip counts the catalog itself.
    const number = n => n.toLocaleString("en-US");
    assert.deepEqual(await page.run(`[...document.querySelectorAll(".lib-stats>div")].map(el => [...el.children].map(c => c.textContent))`),
      [["Total models", number(assets.length)], ["Direct 3D GLB", number(assets.filter(a => a.source === "arcade" || a.source === "objaverse").length)], ["Categories", number(new Set(assets.map(a => a.category)).size)]]);

    // Cards: badges in the corners of a 16:10 stage, readiness first, then the title in two lines at most.
    const cards = await page.run(`[...document.querySelectorAll(".lib-card")].slice(0, 24).map(card => {
      const box = el => el.getBoundingClientRect(), stage = box(card.querySelector(".lib-shot")), corner = [...card.querySelector(".lib-corner").children], h2 = card.querySelector("h2");
      return { id: card.dataset.id, ratio: stage.width / stage.height, kinds: corner.map(el => el.classList[0].slice(4)), license: corner.at(-1).title,
        inside: corner.every(el => { const b = box(el); return b.left >= stage.left && b.right <= stage.right && b.top >= stage.top && b.bottom <= stage.top + stage.height / 3; }),
        right: stage.right - box(corner.at(-1)).right, lines: Math.round(h2.clientHeight / parseFloat(getComputedStyle(h2).lineHeight)),
        look: [...card.querySelectorAll(".lib-look button")].map(b => b.textContent), copy: card.querySelector(".lib-actions>button.primary").textContent };
    })`);
    assert.equal(cards.length, 24);
    for (const card of cards) {
      const a = assets.find(x => x.id === card.id), live = Boolean(previewSource(a, catalog.templates));
      assert.ok(Math.abs(card.ratio - 1.6) < .02, name + " " + card.id + " " + card.ratio);
      assert.deepEqual([card.kinds, card.license, card.inside, card.right < 14, card.lines <= 2, card.copy], [live ? ["ready", "source", "license"] : ["source", "license"], a.license, true, true, true, "Copy for Agent"], name + " " + card.id);
      assert.deepEqual(card.look, live ? ["3D Preview", "Details"] : ["Details"], name + " " + card.id);
    }

    // Two rows that slide under a finger, never wrap, and never take the page along.
    for (const row of ["#quick", "#cats"]) {
      const at = await page.run(`(() => { const el = document.querySelector("${row}"), tops = new Set([...el.children].map(b => Math.round(b.getBoundingClientRect().top))); el.lastElementChild.scrollIntoView({ inline: "end", block: "nearest", behavior: "instant" });
        return { rows: tops.size, last: lands(el.lastElementChild) }; })()`);
      assert.deepEqual(at, { rows: 1, last: true }, name + " " + row);
    }
    // The name of each list stands clear of its choice.
    assert.deepEqual(await page.run(`[...document.querySelectorAll(".lib-select")].filter(el => { const select = el.querySelector("select"); return el.querySelector(".lib-label").getBoundingClientRect().right > select.getBoundingClientRect().left + parseFloat(getComputedStyle(select).paddingLeft) + .5; }).map(el => el.textContent)`), [], name);
    for (const what of ["#q", ".lib-back", "#src", "#license", "#game", "#sort", "[data-toggle=direct]", "[data-toggle=wheels]", ".lib-card .solid", ".lib-card .lib-actions>button"])
      assert.equal(await page.run(`lands(${JSON.stringify(what)})`), true, name + " " + what);
    assert.deepEqual(await page.run("sideways()"), clean, name);
    assert.deepEqual(page.errors, [], name);
    await page.close();
  }));

  jobs.push(...sizes.map(size => t.test("inspector at " + size.join("×"), async () => {
    const page = await openLibrary(chromium, "?src=arcade", size), name = size.join("×");
    await page.run(`document.querySelector('.lib-card .solid').click()`);
    await page.until(`document.getElementById("insp-stage").dataset.state === "ready"`, "the model");
    if (size[0] === 1920) {
      await page.run(`document.activeElement.blur()`);
      await page.shoot("library-inspector-1920.webp");
    }
    assert.deepEqual(await page.run("sideways()"), clean, name);
    assert.deepEqual(await page.run(`overlaps("h2,.insp-head p,.insp-head button,#insp-place,#insp-view canvas", document.querySelector(".insp-head"))`), [], name);
    assert.deepEqual(await page.run(`overlaps("button", document.getElementById("insp-tools"))`), [], name);
    assert.deepEqual(await page.run(`cut("button,a.lib-btn,#insp-stats dd", document.getElementById("inspector"))`), [], name);
    assert.deepEqual(await page.run(`[...document.querySelectorAll("#insp-stats dt")].map(el => el.textContent)`), ["Triangles", "Meshes", "Animation clips", "Bounds W × H × D"]);
    // Each light is a choice of one; the other three switch on their own.
    for (const light of ["daylight", "cyber", "studio"]) {
      assert.equal(await page.run(`lands('[data-light=${light}]')`), true, name + " " + light);
      await page.click(`[data-light=${light}]`);
      assert.deepEqual(await page.run(`[...document.querySelectorAll("[data-light][aria-pressed=true]")].map(b => b.dataset.light)`), [light]);
      await page.until(`getComputedStyle(document.querySelector("[data-light=${light}]")).backgroundColor === "rgb(243, 238, 227)"`, light + " to light up");
    }
    for (const what of ["#insp-wire", "#insp-grid"]) {
      await page.click(what);
      assert.equal(await page.run(`document.querySelector("${what}").getAttribute("aria-pressed") + lands("${what}")`), "truetrue", name + " " + what);
    }
    // Both copies answer where they were pressed, and keep their width.
    for (const [nth, label, holds] of [[1, "Copy for Agent", "arcade-"], [2, "Copy JSON", '"id"']]) {
      const button = `#insp-actions>:nth-child(${nth})`, wide = await page.run(`document.querySelector("${button}").offsetWidth`);
      assert.equal(await page.run(`document.querySelector("${button}").textContent + lands("${button}")`), label + "true", name);
      await page.click(button);
      await page.until(`document.querySelector("${button}").textContent === "Copied!"`, label);
      assert.deepEqual(await page.run(`[document.querySelector("${button}").classList.contains("copied"), document.querySelector("${button}").offsetWidth >= ${wide} - 1, lands("${button}", false)]`), [true, true, true], name + " " + label);
      assert.ok((await page.run("navigator.clipboard.readText()")).includes(holds), label);
    }
    assert.deepEqual(page.errors, [], name);
    await page.close();
  })));

  jobs.push(t.test("the source list, the address and the chips move together", async () => {
    const page = await openLibrary(chromium, "?src=polyhaven&license=cc0", [1280, 720]);
    const count = source => assets.filter(a => a.source === source).length.toLocaleString("en-US") + " of " + assets.length.toLocaleString("en-US") + " models";
    const state = () => page.run(`({ src: document.getElementById("src").value, count: document.getElementById("count").textContent, chips: [...document.querySelectorAll("#active .lib-chip")].length, sources: [...new Set([...document.querySelectorAll(".lib-source")].map(el => el.textContent))] })`);
    assert.deepEqual(await state(), { src: "polyhaven", count: count("polyhaven"), chips: 2, sources: ["Poly Haven"] });
    assert.deepEqual(await page.run(`[...document.querySelectorAll("#src option")].map(o => [o.value, o.textContent])`), [["", "All"], ["arcade", "BotBento Arcade"], ["objaverse", "Objaverse"], ["sketchfab", "Sketchfab"], ["polyhaven", "Poly Haven"]]);
    await page.click("#clear");
    await page.run(`(() => { const el = document.getElementById("src"); el.value = "objaverse"; el.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await page.until(`location.search === "?src=objaverse"`, "the address");
    assert.deepEqual(await state(), { src: "objaverse", count: count("objaverse"), chips: 1, sources: ["Objaverse"] });
    await page.click("#active .lib-chip");
    await page.until(`location.search === ""`, "the plain address");
    assert.equal((await state()).src, "");
    assert.equal(await page.run(`document.getElementById("clear").checkVisibility()`), false);
    assert.deepEqual(page.errors, []);
    await page.close();
  }));

  jobs.push(t.test("the pointer lifts a card, the keyboard shows where it is, and reduced motion stays still", async () => {
    for (const calm of [false, true]) {
      const page = await openLibrary(chromium, "?src=arcade", [1280, 720], { calm });
      await page.point(".lib-card .lib-by");
      await sleep(500);
      const at = await page.run(`(() => { const card = document.querySelector(".lib-card"), css = el => getComputedStyle(el), seconds = el => Math.max(...css(el).transitionDuration.split(",").map(parseFloat));
        return { hover: card.matches(":hover"), still: [css(card).transform, css(card.querySelector("img")).transform].map(v => v === "none"), quick: seconds(card) < .01 && seconds(card.querySelector("img")) < .01 }; })()`);
      assert.deepEqual(at, { hover: true, still: [calm, calm], quick: calm });
      await page.press("Tab", 9);
      for (const what of ["#q", "#quick button", "#cats button", "#src", ".lib-card .solid", ".lib-card .lib-look button:last-child", ".lib-card .lib-actions>a"]) {
        // The search field draws its ring inside itself, the chosen category a second one around itself.
        const ring = await page.run(`(() => { const el = document.querySelector(${JSON.stringify(what)}); el.focus(); const css = getComputedStyle(el); return css.outlineStyle === "solid" && parseFloat(css.outlineWidth) >= 2 ? css.outlineColor + css.boxShadow : css.boxShadow; })()`);
        assert.match(ring, /rgb\(204, 255, 0\)/, what);
      }
      if (calm) {
        await page.click(".lib-card .solid");
        await page.until(`document.getElementById("insp-stage").dataset.state === "ready"`, "the model");
        assert.equal(await page.run(`document.getElementById("insp-spin").getAttribute("aria-pressed")`), "false", "the turntable waits to be asked");
      }
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  }));
  await Promise.all(jobs);
});

test("the built party lobby", { skip, timeout: 240_000, concurrency: 3 }, async t => {
  const chromium = await browser();
  t.after(() => chromium.close());
  const everything = "h1,h2,h3,p,a,button,input,label,li,li>*,.pt-tags small";

  /** What must hold in every state: nothing sideways, covered or cut, and every control in reach. */
  async function look(page, name) {
    assert.deepEqual(await page.run("sideways()"), clean, name);
    assert.deepEqual(await page.run(`overlaps(${JSON.stringify(everything)}, document.querySelector(".pt-card"))`), [], name);
    assert.deepEqual(await page.run(`cut("footer button,.pt-pill,.pt-state,.pt-switch,.pt-tags small,h3", document.querySelector(".pt-card"))`), [], name);
    assert.deepEqual(await page.run(`[...document.querySelectorAll(".pt-card :is(button,a,input)")].filter(el => el.checkVisibility() && !lands(el)).map(el => el.outerHTML.slice(0, 90))`), [], name + " out of reach");
    assert.deepEqual(await page.run(`[...document.querySelectorAll(".pt-card li")].filter(li => [...li.children].some(el => { const a = el.getBoundingClientRect(), b = li.getBoundingClientRect(); return a.right > b.right + .5 || a.left < b.left - .5 || a.top < b.top - .5 || a.bottom > b.bottom + .5; })).map(li => li.textContent)`), [], name + " row");
    await page.run(`document.querySelector("#party-panel").scrollTop = 0`);
  }
  /** The main action is on the screen before any scrolling: lime, with dark words on it. */
  async function main(page, action, name) {
    const at = await page.run(`(() => { const el = document.querySelector("footer .pt-main"); return { action: el.dataset.do, seen: el.getBoundingClientRect().bottom <= innerHeight && lands(el, false), colour: getComputedStyle(el).backgroundColor, contrast: contrast(el), tall: el.offsetHeight >= (innerHeight < 341 ? 40 : 44), count: document.querySelectorAll(".pt-card .pt-main").length }; })()`);
    assert.ok(at.contrast > 7, name + " " + at.contrast);
    delete at.contrast;
    assert.deepEqual(at, { action, seen: true, colour: "rgb(204, 255, 0)", tall: true, count: 1 }, name);
  }

  const jobs = sizes.map(size => t.test("host at " + size.join("×"), async () => {
    const room = party([]).p, name = size.join("×"), phone = size[0] < 900;
    const page = await openParty(chromium, size, { room, share: phone });
    const act = (n, action, more) => apply(room, n, { round: room.round, action, ...more }, games, 1);
    const arrive = (who, ready) => { const n = takeSeat(room, who); act(n, "name", { name: who }); if (ready) act(n, "ready", { ready }); return n; };
    await look(page, name + " start");
    await main(page, "join", name + " start");
    await page.click("[data-do=join]");
    await page.until(`document.querySelectorAll(".pt-card li").length === 4`, "the lobby");
    await look(page, name + " alone");
    await main(page, "invite", name + " alone");
    act(page.you, "name", { name: "Nadia" });
    arrive("Mateo", true);
    arrive("Kenji", true);
    await page.sync();
    await look(page, name + " ready");
    await main(page, "launch", name + " ready");
    if (size[0] === 1920) await page.shoot("party-lobby-desktop-1920.webp");
    // The pills: who is who in a quiet tone, and the state at the far end of every row.
    const pills = await page.run(`[...document.querySelectorAll(".pt-card li")].map(li => { const state = li.querySelector(".pt-state"); return { pills: [...li.querySelectorAll(".pt-pill")].map(el => el.textContent), state: state?.textContent, last: !state || li.lastElementChild === state }; })`);
    assert.deepEqual(pills, [{ pills: ["You", "Host"], state: "Ready", last: true }, { pills: [], state: "Ready", last: true }, { pills: [], state: "Ready", last: true }, { pills: [], last: true }], name);
    assert.equal(new Set(await page.run(`[".pt-you", ".pt-host", ".pt-state"].map(s => getComputedStyle(document.querySelector(s)).color + getComputedStyle(document.querySelector(s)).backgroundColor)`)).size, 3, "three looks");
    await page.click("[data-do=copy]");
    await page.until(`document.querySelector(".pt-copy.pt-done")?.textContent === "Link copied"`, "the copy");
    assert.equal(await page.run("navigator.clipboard.readText()"), siteOrigin + "/blockzero.html#party=" + code);
    await look(page, name + " copied");
    // The longest name, in a full party that still waits for somebody.
    const last = arrive("Wolfeschlegelstein");
    await page.sync();
    await look(page, name + " full");
    assert.equal(await page.run(`document.querySelector("footer .pt-wait").textContent + document.querySelector("footer .pt-wait").disabled + Boolean(document.querySelector(".pt-main,[data-do=copy],[data-do=share]"))`), "3 of 4 readytruefalse", name);
    act(last, "ready", { ready: true });
    await page.sync();
    await page.click("[data-do=launch]");
    for (const end = Date.now() + 3000; !page.sent.length && Date.now() < end;) await sleep(20);
    assert.deepEqual(page.sent.map(m => m.action), ["launch"], name);

    await page.click("[data-do=pick]");
    assert.equal(await page.run(`document.querySelectorAll(".pt-list button").length`), titles.length);
    assert.equal(await page.run(`[...document.querySelectorAll(".pt-list button")].filter(b => b.disabled).length`), titles.filter(g => isPairGame(g.id)).length, "games for two are closed to four");
    assert.deepEqual(await page.run("sideways()"), clean, name + " games");
    assert.deepEqual(await page.run(`overlaps(".pt-list button,.pt-list button>:not(svg),.pt-results p")`), [], name + " games");
    await page.click("[data-do=close]");
    act(page.you, "select", { game: titles.find(g => isPairGame(g.id)).id });
    await page.sync();
    await look(page, name + " too many");
    await main(page, "pick", name + " too many");
    assert.deepEqual(page.errors, [], name);
    await page.close();
  }));

  jobs.push(...sizes.map(size => t.test("guest and name at " + size.join("×"), async () => {
    const { p: room } = party(["Mateo", "Kenji"], { ready: ["Kenji"] }), name = size.join("×");
    const page = await openParty(chromium, size, { room, share: size[0] < 900 }, "#party=" + code);
    assert.equal(await page.run(`document.querySelector("h3").textContent`), "Join this party?");
    await page.click("[data-do=join]");
    await page.until(`document.querySelectorAll(".pt-card li").length === 4`, "the lobby");
    await look(page, name + " guest");
    await main(page, "ready", name + " guest");
    assert.equal(await page.run(`document.querySelector('[data-do=name]').textContent`), "Add name");

    // A name by Enter, one the party refuses, and one by the button. There is no form to submit.
    const type = async text => { await page.run(`document.querySelector(".pt-name input").select()`); await page.send("Input.insertText", { text }); };
    await page.click("[data-do=name]");
    assert.equal(await page.run(`document.activeElement.name + document.forms.length`), "name0");
    await look(page, name + " name");
    await main2(page, name);
    await type("no@way");
    await page.press("Enter", 13, "\r");
    assert.match(await page.run(`document.querySelector(".pt-name p").textContent`), /^Use 1–18 letters/);
    assert.deepEqual(page.sent, []);
    await look(page, name + " refused");
    await type("Nadia");
    await page.press("Enter", 13, "\r");
    await page.until(`document.querySelector("[data-do=name] b")?.textContent === "Nadia"`, "the name by Enter");
    await page.click("[data-do=name]");
    await type("Nadia R");
    await page.click("[data-do=save]");
    await page.until(`document.querySelector("[data-do=name] b")?.textContent === "Nadia R"`, "the name by the button");
    assert.deepEqual(page.sent.map(m => m.name), ["Nadia", "Nadia R"]);
    if (size[0] === 390) await page.shoot("party-lobby-mobile-390.webp");

    await page.click("[data-do=ready]");
    await page.until(`document.querySelector(".pt-undo")`, "Ready");
    assert.equal(await page.run(`document.querySelector("[data-do=ready]").closest(".pt-card").querySelectorAll(".pt-ok").length`), 3);
    await look(page, name + " ready");
    await page.click("[data-do=ready]");
    await page.until(`document.querySelector("footer .pt-main")?.dataset.do === "ready"`, "undo");
    // The open seat is the way to invite once the main button is taken.
    await page.click("li [data-do=invite]");
    assert.deepEqual(await page.run("opened"), [["https://app.botbento.com/?arcadeInvite=party#blockzero." + code, "_blank"]]);
    if (size[0] < 900) {
      await page.click("[data-do=share]");
      await page.until("window.shared?.url", "the share sheet");
      assert.equal(await page.run("shared.url"), siteOrigin + "/blockzero.html#party=" + code);
    }
    await page.click("[data-do=leave]");
    await page.until(`document.querySelector("h3").textContent === "You left the party"`, "the way out");
    await look(page, name + " left");
    await main(page, "new", name + " left");
    assert.deepEqual(page.errors, [], name);
    await page.close();
  })));
  // The name screen has its one button under the field, not in a footer.
  async function main2(page, name) {
    assert.deepEqual(await page.run(`(() => { const el = document.querySelector("[data-do=save]"); return [el.getBoundingClientRect().bottom <= innerHeight && lands(el, false), getComputedStyle(el).backgroundColor, contrast(el) > 7]; })()`), [true, "rgb(204, 255, 0)", true], name + " Save name");
  }

  jobs.push(t.test("BotBento's frame, which may not submit forms", async () => {
    const { p: room } = party(["Mateo"]);
    // Any page of the site will do around it.
    const page = await open(chromium, "/library", [390, 844], { room, frame: true, ready: `document.querySelector("#count")` });
    await page.run(`(() => { const frame = document.createElement("iframe"); frame.sandbox = "allow-scripts allow-same-origin"; frame.src = "/blockzero.html#party=${code}"; frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:99"; document.body.replaceChildren(frame); })()`);
    const inside = source => `(() => { const document = frames[0].document; return ${source}; })()`;
    await page.until(inside(`document.querySelector("#party-panel.pt-app [data-do=join]")`) + " !== null", "the framed party");
    assert.equal(await page.run(inside(`Boolean(document.querySelector("[data-do=exit]"))`)), true, "its way back");
    await page.run(inside(`document.querySelector("[data-do=join]").click()`));
    await page.until(inside(`document.querySelectorAll(".pt-card li").length === 4`), "the lobby");
    for (const [name, save] of [["By Enter", () => page.press("Enter", 13, "\r")], ["By button", () => page.run(inside(`document.querySelector("[data-do=save]").click()`))]]) {
      await page.run(inside(`document.querySelector("[data-do=name]").click()`));
      await page.run(inside(`(frames[0].focus(), document.querySelector(".pt-name input").focus(), document.querySelector(".pt-name input").select())`));
      await page.send("Input.insertText", { text: name });
      await save();
      await page.until(inside(`document.querySelector("[data-do=name] b")?.textContent === ${JSON.stringify(name)}`), name);
    }
    assert.equal(await page.run("frames[0].sideways().page"), 0);
    assert.deepEqual(page.errors, []);
    await page.close();
  }));

  jobs.push(t.test("with reduced motion nothing moves, and the keyboard is always seen", async () => {
    const { p: room } = party(["Mateo"]);
    const page = await openParty(chromium, [1280, 720], { room, calm: true }, "#party=" + code);
    await page.click("[data-do=join]");
    await page.until(`document.querySelectorAll(".pt-card li").length === 4`, "the lobby");
    await page.point("footer .pt-main");
    assert.equal(await page.run(`document.querySelector("footer .pt-main").matches(":hover")`), true);
    assert.deepEqual(await page.run(`[...document.querySelectorAll("#party-panel *")].filter(el => { const css = getComputedStyle(el); return css.animationName !== "none" || css.transitionDuration.split(",").some(v => parseFloat(v) > .01); }).map(el => el.outerHTML.slice(0, 80))`), []);
    assert.equal(await page.run(`getComputedStyle(document.querySelector("footer .pt-main")).transform`), "none");
    await page.press("Tab", 9);
    assert.deepEqual(await page.run(`[...document.querySelectorAll(".pt-card button:not(:disabled)")].filter(el => { el.focus(); const css = getComputedStyle(el); return css.outlineStyle !== "solid" || parseFloat(css.outlineWidth) < 2; }).map(el => el.outerHTML.slice(0, 80))`), []);
    assert.deepEqual(page.errors, []);
    await page.close();
  }));
  await Promise.all(jobs);
});
