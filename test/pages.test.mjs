import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { best, levels, titles } from "../src/catalog.js";
import { backLink, markPlace } from "../src/back.js";
import { avifSet } from "../src/brand.js";
import { ago, playClock, playtime, readHistory } from "../src/history.js";
import { career, goals, lanternKey, medalCount, nextMedal, standing, targets, topScore } from "../src/medals.js";
import { added, latest, notes, runLength } from "../src/notes.js";
import { shots } from "../src/shots.js";
import { gamePage, headlines, homePage, library, notFoundPage } from "../src/views.js";
import { ACHIEVEMENTS } from "../src/games/blockzero/awards.js";
import { encode, opening } from "../src/lantern/board.js";
import { serveSite, siteOrigin } from "../worker/site.js";

const memory = () => { const kept = new Map(); return { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k) }; };
const ids = titles.map(g => g.id);

test("play time counts only while a game runs on a visible page", () => {
  const storage = memory(), heard = {};
  let time = 1e12;
  const doc = { hidden: false, addEventListener: (type, fn) => { heard[type] = fn; } };
  const clock = playClock(storage, "coastline", { now: () => time, doc, win: null });
  const pass = seconds => { time += seconds * 1000; };
  pass(30); // the menu
  clock.start(); clock.active(true); pass(20);
  clock.active(false); pass(300); // paused
  clock.active(true); pass(10);
  doc.hidden = true; heard.visibilitychange(); pass(600); // another tab
  doc.hidden = false; heard.visibilitychange(); pass(5);
  clock.active(false);
  assert.deepEqual(clock.finish({ level: "expert", score: 1234 }), { game: "coastline", level: "expert", score: 1234, seconds: 35 });
  const saved = readHistory(storage);
  assert.equal(saved.games.coastline.seconds, 35);
  assert.equal(saved.games.coastline.plays, 1);
  assert.equal(saved.expert, 1);
  assert.equal(saved.runs[0].at, time);
  for (let i = 0; i < 40; i++) clock.finish({ score: i });
  assert.equal(readHistory(storage).runs.length, 20);
  assert.equal(readHistory(storage).games.coastline.plays, 41);
});

test("a damaged or blocked history starts empty and never stops a game", () => {
  const storage = memory();
  for (const bad of ["{", "[]", "null", '{"games":{"<b>":{"plays":1}},"runs":[{"game":"coastline"},{"game":7}]}', '{"games":4,"runs":4}']) {
    storage.setItem("botbento.arcade.history.v1", bad);
    assert.deepEqual(readHistory(storage), { games: {}, runs: [], expert: 0 });
  }
  const blocked = { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } };
  assert.equal(playClock(blocked, "skyloom", { doc: null, win: null }).finish({ score: 5 }).score, 5);
  assert.deepEqual([0, 30, 60, 3600, 5400].map(playtime), ["0 min", "Under a minute", "1 min", "1 h", "1 h 30 min"]);
  assert.deepEqual([0, 5, 90, 1500, 4000].map(m => ago(0, m * 60000)), ["just now", "5 min ago", "1 h ago", "yesterday", "2 days ago"]);
});

test("medals and goals follow the scores saved on this device", () => {
  assert.deepEqual(Object.keys(targets).sort(), [...ids].sort());
  for (const [id, steps] of Object.entries(targets)) assert.ok(steps.length === 3 && steps[0] < steps[1] && steps[1] < steps[2], id);
  assert.equal(lanternKey, "lantern:best:" + encode(opening));
  const storage = memory(), game = titles.find(g => g.id === "coastline");
  assert.equal(topScore(storage, game), 0);
  assert.equal(nextMedal("coastline", 0).tier, "bronze");
  best(storage, game, "relaxed", 33000);
  assert.equal(medalCount("coastline", topScore(storage, game)), 2);
  assert.equal(nextMedal("coastline", 48000), null);
  storage.setItem(lanternKey, "2800");
  const { stats, goals: list } = standing(storage, readHistory(storage));
  assert.equal(stats.medals, 5);
  assert.equal(stats.gold, 1);
  assert.equal(stats.played, 2);
  assert.ok(list.length === goals.length && list.every(g => g.done >= 0 && g.done <= g.goal));
  assert.equal(career(storage), null);
  storage.setItem("blockzero.profile.v1", '{"stats":{"matches":3,"wins":-1,"kills":"x"}}');
  assert.equal(career(storage).matches, 3);
  assert.equal(career(storage).wins, 0);
});

test("every game has pictures, an updates list and a page that works without scripts", () => {
  for (const g of library) {
    assert.ok(shots[g.id].length >= 4 && runLength[g.id], g.id);
    for (const { small, large, alt } of shots[g.id]) {
      assert.ok(alt.length > 8);
      for (const file of [small, large]) assert.ok(existsSync(new URL("../public/" + file.slice(2), import.meta.url)), file);
    }
    const dates = notes[g.id].map(n => n.date);
    assert.deepEqual(dates, [...dates].sort().reverse(), g.id + " updates are newest first");
    assert.ok(dates.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= added(g.id)));
    const page = gamePage(g, { awards: g.id === "blockzero" ? ACHIEVEMENTS : [] });
    assert.ok(page.includes(`href="./${g.id}.html"`), g.id + " needs a play link");
    assert.equal(page.match(/<h1>/g).length, 1);
    assert.equal(page.match(/data-shot=/g).length, shots[g.id].length);
    assert.ok(!/undefined|NaN|\[object/.test(page), g.id);
  }
  const home = homePage();
  for (const id of ids) assert.ok(home.includes(`href="./games/${id}"`) && home.includes(`href="./${id}.html"`), id);
  assert.ok(!/undefined|NaN|\[object/.test(home));
  assert.equal(headlines().length, 6);
  assert.equal(new Set(headlines().map(n => n.text)).size, 6);
  assert.equal(latest().length, titles.length);
});

test("page styles stay out of the games and downloaded copies", () => {
  const read = name => readFileSync(new URL("../src/" + name, import.meta.url), "utf8");
  for (const file of ["player.js", "gallery.js", "ui.js", "solo.js", "history.js", "friends.js"])
    assert.ok(!/site\.css|views\.js|auras\.js/.test(read(file)), file);
  assert.ok(!/\.site\b/.test(read("style.css")));
});

test("each game's page has one address, and old play links go straight to the game", async () => {
  const games = new Set(ids), asked = [];
  const get = path => serveSite(new Request(siteOrigin + path), games, async url => { asked.push(url); return new Response("<h1>", { headers: { "Content-Type": /webp$/.test(url) ? "image/webp" : "text/html" } }); });
  for (const id of ids) {
    const page = await get("/games/" + id);
    assert.equal(page.status, 200);
    assert.ok(asked.at(-1).endsWith("/games/" + id + ".html"));
    assert.match(page.headers.get("Content-Security-Policy"), /base-uri 'self'/);
    for (const end of ["/", ".html"]) {
      const moved = await get("/games/" + id + end);
      assert.equal(moved.status, 308);
      assert.equal(moved.headers.get("Location"), "/games/" + id);
    }
    const old = await get("/?game=" + id + "&level=expert");
    assert.equal(old.status, 307);
    assert.equal(old.headers.get("Location"), "/" + id + ".html?level=expert");
  }
  assert.equal((await get("/games")).headers.get("Location"), "/#library");
  assert.equal((await get("/shots/coastline-1-s.webp")).headers.get("Content-Type"), "image/webp");
  for (const path of ["/games/missing", "/games/coastline/more", "/shots/missing-1.webp", "/shots/coastline-0.webp", "/shots/coastline-1.png", "/shots/"])
    assert.equal((await get(path)).status, 404, path);
  assert.equal((await get("/?game=missing")).status, 200);
});

test("a wrong address shows people a page and answers everything else briefly", async () => {
  const games = new Set(ids), upstream = "https://djasha.github.io/botbento-arcade/";
  const get = (path, headers, source) => serveSite(new Request(siteOrigin + path, { headers }), games, source ?? (async url => {
    assert.equal(url, upstream + "404.html");
    return new Response(`<base href="${upstream}"><h1>`, { headers: { "Content-Type": "text/html" } });
  }));
  for (const headers of [{ "Sec-Fetch-Dest": "document" }, { Accept: "text/html,*/*" }]) {
    const page = await get("/games/missing", headers);
    assert.equal(page.status, 404);
    assert.equal(page.headers.get("X-Robots-Tag"), "noindex");
    assert.match(page.headers.get("Content-Security-Policy"), /default-src 'self'/);
    assert.equal(await page.text(), `<base href="${siteOrigin}/"><h1>`);
  }
  const brief = await get("/assets/gone.js", { Accept: "*/*" }, () => { throw new Error("No read"); });
  assert.equal(brief.status, 404);
  assert.equal(await brief.text(), "Page not found");
  assert.equal(await (await get("/nope", { Accept: "text/html" }, async () => { throw new Error("offline"); })).text(), "Page not found");
  const page = notFoundPage();
  assert.ok(!/data-fav|undefined/.test(page) && page.includes('href="./#library"'));
});

test("Back returns to the page before only when that page is ours", () => {
  const sessionStorage = memory();
  const tab = (keys, index = keys.length - 1) => {
    const win = { sessionStorage, went: 0, history: { back() { win.went++; } }, addEventListener() {},
      navigation: { entries: () => keys.map((key, index) => ({ key, index, url: null })), currentEntry: { key: keys[index], index }, addEventListener() {} } };
    return Object.assign(win, { top: win });
  };
  const press = (win, extra = {}) => {
    let follow = true, click;
    backLink({ addEventListener: (_, fn) => { click = fn; } }, win);
    click({ button: 0, preventDefault() { follow = false; }, ...extra });
    assert.equal(win.went, follow ? 0 : 1);
    return follow ? "link" : "back";
  };
  assert.equal(press(tab(["play"])), "link"); // a shared link
  markPlace(tab(["home"]));
  assert.equal(press(tab(["home", "play"])), "back");
  assert.equal(press(tab(["home", "play"]), { metaKey: true }), "link"); // a new tab
  assert.equal(press(Object.assign(tab(["home", "play"]), { top: {} })), "link"); // inside another page
  assert.equal(press(tab(["home", "play", "another"])), "link");
  markPlace(tab(["home", "game", "play"], 1));
  assert.equal(press(tab(["home", "game", "play"])), "back");
  assert.equal(press({ ...tab(["game", "play"]), navigation: undefined, went: 0 }), "link"); // an older browser
});

test("every cover has its AVIF copies, and only those are served", async () => {
  const games = new Set(ids), seen = new Set(readdirSync(new URL("../public/covers/avif/", import.meta.url)));
  const get = path => serveSite(new Request(siteOrigin + path), games, async () => new Response("x", { headers: { "Content-Type": "image/avif" } }));
  for (const id of ids) for (const [, path, width] of avifSet(id).matchAll(/\.(\/covers\/avif\/\S+) (\d+)w/g)) {
    assert.ok(seen.delete(path.split("/").pop()), path);
    assert.equal((await get(path)).headers.get("Content-Type"), "image/avif", path + width);
  }
  assert.deepEqual([...seen], []);
  for (const path of ["/covers/avif/missing-640.avif", "/covers/avif/coastline-800.avif", "/covers/avif/coastline-640.webp"])
    assert.equal((await get(path)).status, 404, path);
});
