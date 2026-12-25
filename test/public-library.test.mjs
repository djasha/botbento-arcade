import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { exclusion, summary, thumbURL } from "../scripts/export-public-library.mjs";
import { agentSnippet, categories, links, prepare, readState, search, writeState, emptyState } from "../src/library.js";
import { homePage } from "../src/views.js";
import { serveSite, siteOrigin } from "../worker/site.js";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const text = read("public/library/catalog.json");
const catalog = JSON.parse(text);
const assets = prepare(JSON.parse(text).assets);
const licences = ["CC-BY-4.0", "CC-BY-SA-4.0", "CC-BY-ND-4.0", "CC-BY-NC-4.0", "CC-BY-NC-SA-4.0", "CC-BY-NC-ND-4.0",
  "CC0-1.0", "Free Standard"];
const find = patch => search(assets, { ...emptyState, ...patch });

test("the public catalog is a compact, complete index", () => {
  assert.ok(Buffer.byteLength(text) <= 1200 * 1024, "catalog is " + Buffer.byteLength(text) + " bytes");
  assert.ok(catalog.assets.length >= 1000);
  assert.equal(new Set(catalog.assets.map(a => a.id)).size, catalog.assets.length);
  assert.deepEqual(catalog.counts, summary(catalog.assets));
  const fields = new Set(["id", "title", "author", "license", "source", "category", "tags", "tris", "anims", "likes",
    "shard", "thumb", "gameFit", "flags", "notes"]);
  for (const a of catalog.assets) {
    if (a.source === "arcade") {
      const id = a.id.slice("arcade-".length);
      assert.match(a.id, /^arcade-[a-z0-9-]+$/);
      assert.ok(a.title && a.author && a.tags.includes("arcade-original") && categories.includes(a.category));
      assert.equal(a.license, "MIT");
      assert.ok(a.tris > 0 && a.meshes > 0 && a.bytes > 0 && !a.shard);
      const at = links(a, catalog.templates);
      assert.equal(at.thumb, "./covers/" + id + "-model.webp");
      assert.equal(at.url, siteOrigin + "/#asset-" + id);
      assert.equal(at.glb, siteOrigin + "/artifacts/" + id + ".glb");
      assert.equal(new URL(at.studio).searchParams.get("assetUrl"), at.glb);
      continue;
    }
    assert.ok(Object.keys(a).every(key => fields.has(key)), "unexpected field on " + a.id);
    assert.match(a.id, /^(?:[0-9A-Za-z]{20,32}|polyhaven-\w+)$/);
    assert.ok(a.title && a.author && Array.isArray(a.tags), a.id);
    assert.ok(categories.includes(a.category), a.id + " category " + a.category);
    assert.ok(licences.includes(a.license), a.id + " licence " + a.license);
    assert.ok(["objaverse", "sketchfab", "polyhaven"].includes(a.source), a.id);
    assert.equal(Boolean(a.shard), a.source === "objaverse", a.id);
    if (a.shard) assert.match(a.shard, /^\d{3}-\d{3}$/);
    const at = links(a, catalog.templates);
    for (const url of Object.values(at).filter(Boolean)) {
      assert.match(url, /^https:\/\/(?:sketchfab\.com|huggingface\.co|media\.sketchfab\.com|cdn\.polyhaven\.com|polyhaven\.com|api\.polyhaven\.com)\/[^{}\s]+$/, a.id);
    }
    assert.equal(at.thumb, thumbURL(a.thumb));
  }
});

test("nothing private or unfit for a public page is listed", () => {
  assert.doesNotMatch(text, /\/(?:home|Users)\/|file:|localFile|authorUsername|downloadStatus|botbento-asset-library|sizeBytes/);
  assert.doesNotMatch(text, /antisemit/i);
  for (const a of catalog.assets) {
    assert.doesNotMatch([a.title, a.author, ...a.tags].join(" "), /\b(?:nsfw|nude|naked|porn|hentai|bikini|lingerie|topless|brothel|erotic)\b/i, a.id);
  }
  // No model files travel with the index.
  assert.deepEqual(readdirSync(new URL("../public/library/", import.meta.url)), ["catalog.json"]);
  const base = { id: "a".repeat(32), title: "Crate", author: "maker", authorUsername: "maker", tags: [], downloadStatus: "downloaded", ipFlag: null };
  assert.equal(exclusion(base), undefined);
  assert.equal(exclusion({ ...base, downloadStatus: "view_only" }), "view only");
  assert.equal(exclusion({ ...base, authorUsername: "antisemitic" }), "offensive author name");
  assert.equal(exclusion({ ...base, tags: ["bikini"] }), "adult content");
  assert.equal(exclusion({ ...base, ipFlag: "game-rip" }), "game rip");
});

test("search, filters and shareable addresses agree", () => {
  const state = readState("?q=cyberpunk&cat=vehicles&tag=animated&src=objaverse");
  assert.deepEqual(state, { ...emptyState, q: "cyberpunk", cat: "vehicles", tag: "animated", src: "objaverse" });
  assert.deepEqual(readState(writeState(state)), state);
  assert.equal(writeState(emptyState), "");
  assert.deepEqual(readState("?cat=nope&sort=%3Cb%3E&license=x"), emptyState);

  const all = find({});
  assert.equal(all.hits.length, catalog.assets.length);
  assert.equal(Object.values(all.counts).reduce((a, b) => a + b), catalog.assets.length);
  const vehicles = find({ cat: "vehicles" });
  assert.equal(vehicles.hits.length, all.counts.vehicles);
  assert.deepEqual(vehicles.counts, all.counts, "category pills count the other filters only");
  const shared = find(state);
  assert.ok(shared.hits.every(a => a.category === "vehicles" && a.source === "objaverse" && a.anims > 0 && a.text_.includes("cyberpunk")));
  assert.ok(find({ direct: true }).hits.every(a => a.shard || a.source === "polyhaven" || a.source === "arcade"));
  assert.ok(find({ wheels: true }).hits.every(a => a.flags.includes("wheel-nodes")));
  assert.ok(find({ license: "cc0" }).hits.every(a => a.license === "CC0-1.0"));
  assert.ok(find({ license: "by" }).hits.every(a => a.license.startsWith("CC-BY") && !a.license.includes("NC")));
  assert.ok(find({ license: "nc" }).hits.every(a => a.license.startsWith("CC-BY-NC")));
  for (const game of ["blockzero", "apexgt", "ironroad"]) assert.ok(find({ game }).hits.length, game);
  const low = find({ sort: "tris" }).hits.filter(a => a.tris !== undefined).map(a => a.tris);
  assert.deepEqual(low, [...low].sort((a, b) => a - b));
  const animated = find({ sort: "anim" }).hits.map(a => a.anims > 0);
  assert.equal(animated.indexOf(false), animated.filter(Boolean).length);
  const one = assets[0];
  assert.deepEqual(find({ q: one.id }).hits, [one]);
  assert.equal(find({ q: "zzzznotamodel" }).hits.length, 0);

  const times = Array.from({ length: 41 }, (_, i) => {
    const started = performance.now();
    find({ q: ["", "cyberpunk", "gun", "sci fi car"][i % 4], sort: ["likes", "az", "tris"][i % 3] });
    return performance.now() - started;
  }).sort((a, b) => a - b);
  assert.ok(times[20] < 10, "median search took " + times[20].toFixed(1) + " ms");
});

test("an agent copy carries the licence, the credit and a way to fetch", () => {
  const pick = source => assets.find(a => a.source === source);
  const open = JSON.parse(agentSnippet(pick("objaverse"), catalog.templates));
  assert.match(open.glb, /^https:\/\/huggingface\.co\/datasets\/allenai\/objaverse\/resolve\/main\/glbs\/\d{3}-\d{3}\/[0-9A-Za-z]{20,32}\.glb$/);
  assert.ok(open.fetch.startsWith("curl -L -o ") && open.license && open.credit.includes(open.author));
  const token = JSON.parse(agentSnippet(pick("sketchfab"), catalog.templates));
  assert.ok(!token.glb && token.fetch.includes("your own API token"));
  const cc0 = JSON.parse(agentSnippet(pick("polyhaven"), catalog.templates));
  assert.match(cc0.files, /^https:\/\/api\.polyhaven\.com\/files\/\w+$/);
  assert.equal(cc0.license, "CC0-1.0");
});

test("the Arcade links the library and the Worker serves it", async () => {
  assert.ok(homePage().includes('<a href="./library.html">Asset Library</a>'));
  assert.ok(!read("library.html").includes("style.css"), "style.css is for games and the Arcade pages");
  const games = new Set(["blockzero"]);
  const files = { "library.html": [read("library.html"), "text/html"], "library/catalog.json": [text, "application/json"], "index.html": ["<p>home", "text/html"] };
  const asked = [];
  const get = (path, headers) => serveSite(new Request(siteOrigin + path, { headers }), games, async url => {
    const name = url.slice(url.indexOf("botbento-arcade/") + "botbento-arcade/".length);
    asked.push(name);
    const file = files[name];
    return file ? new Response(file[0], { headers: { "Content-Type": file[1] } }) : new Response("", { status: 404 });
  });

  for (const path of ["/library", "/library.html", "/library?q=cyberpunk&cat=vehicles"]) {
    const page = await get(path);
    assert.equal(page.status, 200, path);
    assert.equal(page.headers.get("Content-Type"), "text/html; charset=utf-8");
    const policy = page.headers.get("Content-Security-Policy");
    assert.match(policy, /img-src 'self' https:\/\/media\.sketchfab\.com https:\/\/cdn\.polyhaven\.com /);
    assert.match(policy, /default-src 'self'/);
    assert.match(await page.text(), /3D Asset Library/);
  }
  assert.deepEqual(asked, ["library.html", "library.html", "library.html"], "the query is never passed upstream");
  assert.doesNotMatch((await get("/")).headers.get("Content-Security-Policy"), /sketchfab|polyhaven/);

  const data = await get("/library/catalog.json");
  assert.equal(data.status, 200);
  assert.equal(data.headers.get("Content-Type"), "application/json; charset=utf-8");
  assert.equal(data.headers.get("Cache-Control"), "public, max-age=300");
  assert.equal(data.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(data.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal((await data.json()).assets.length, catalog.assets.length);

  const slash = await get("/library/?cat=weapons");
  assert.equal(slash.status, 308);
  assert.equal(slash.headers.get("Location"), "/library?cat=weapons");
  for (const path of ["/library/other.json", "/library/model.glb", "/libraryx"]) assert.equal((await get(path)).status, 404, path);
});
