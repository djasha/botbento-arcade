import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Script } from "node:vm";
import { buildFiles, chunkSize, limit, packFursanWebgl } from "../scripts/pack-fursan-webgl.mjs";
import { syncLibraryGames } from "../scripts/sync-library-games.mjs";
import { verifyUnity } from "../scripts/verify.mjs";
import { digest, exportAsset } from "../scripts/pack.mjs";
import { titles } from "../src/catalog.js";
import { agentSnippet, links, prepare, readState, search } from "../src/library.js";
import { sanitizeExternal } from "../src/releases.js";
import { allGames, filteredGames, homePage, rail } from "../src/views.js";
import { cleanReport } from "../worker/reports.js";
import { serveSite, siteOrigin } from "../worker/site.js";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "arcade-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("pack a Unity export with a short final chunk and no private inputs", async t => {
  const dir = await fixture(t), out = join(dir, "player");
  await mkdir(join(dir, "Build"));
  await mkdir(join(dir, "TemplateData"));
  for (const file of buildFiles) await writeFile(join(dir, "Build", file), "/* compiled */");
  const data = Buffer.alloc(chunkSize + 137, 7);
  data.fill(42, chunkSize);
  await writeFile(join(dir, "Build/WebGL.data.unityweb"), data);
  for (const path of ["index.html", "Build/Debug.cs", "TemplateData/review.key", "TemplateData/.private.css"])
    await writeFile(join(dir, path), "private text");
  await writeFile(join(dir, "TemplateData/cover.jpg"), "cover");
  await packFursanWebgl(dir, out);
  const files = new Map();
  for (const path of await readdir(out, { recursive: true })) {
    if (!["Build", "TemplateData"].includes(path)) files.set("fursan-play/" + path, await readFile(join(out, path)));
  }
  assert.equal(files.size, 9);
  assert.equal(verifyUnity(new Map()), false);
  assert.equal(verifyUnity(files), true);
  assert.deepEqual(JSON.parse(files.get("fursan-play/Build/chunks.json")), {
    chunks: [{ file: "WebGL.data.part00", ...digest(data.subarray(0, chunkSize)) },
      { file: "WebGL.data.part01", ...digest(data.subarray(chunkSize)) }],
    totalBytes: data.length, dataSha256: digest(data).sha256,
  });
  const html = files.get("fursan-play/index.html").toString();
  const scriptPath = "fursan-play/Build/fursan-player.js";
  const script = files.get(scriptPath).toString();
  assert.doesNotMatch(html + script, /private text|WebGL.data.unityweb|location\.(hash|href|search)/);
  assert.match(html, /href="\.\.\/"[^>]+aria-label="Back to Arcade"/);
  assert.match(html, /id="toggle"[^>]*aria-expanded="true"/);
  assert.match(html, /<h1 lang="ar" dir="rtl">فُرسان الحسنات<\/h1><p>Fursan Al-Hasanat/);
  assert.doesNotMatch(html, /<script(?! src=)/);
  assert(html.includes('src="Build/fursan-player.js?v=' + digest(script).sha256.slice(0, 16) + '"'));
  assert.match(script, /dataUrl: blobUrl/);
  assert.match(script, /URL.revokeObjectURL\(blobUrl\)/);
  const missing = new Map(files);
  missing.delete(scriptPath);
  assert.throws(() => verifyUnity(missing), /Missing Unity player script/);
  await t.test("quick reports use fixed tags and send no page or personal data", async () => {
    // Run the generated shell up to its WebGL fallback. Reporting works even there.
    const elements = Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => [id, {}]));
    const posts = [];
    await new Script(script).runInNewContext({
      window: { addEventListener() {} }, matchMedia: () => ({ matches: false }),
      navigator: {}, innerWidth: 390, innerHeight: 844, AbortController, AbortSignal,
      document: { getElementById: id => elements[id], createElement: () => ({ getContext: () => null }) },
      fetch(url, options) {
        posts.push({ url, ...options });
        return Response.json({ ok: true, id: "saved" }, { status: 201 });
      },
    });
    const { form, category, message, notice, presets } = elements;
    form.reset = () => {};
    category.value = "bug";
    message.value = "";
    const submit = value => form.onsubmit({ preventDefault() {}, submitter: { value } });
    await submit("");
    assert.equal(posts.length, 0);
    for (const tag of ["collision", "ui"]) {
      await submit(tag);
      assert.deepEqual(JSON.parse(posts.at(-1).body).tags, [tag]);
    }
    const tags = ["collision", "ui", "controls", "graphics", "audio", "performance"];
    for (const tag of tags) elements[tag].checked = true;
    form.oninput();
    assert(presets.disabled);
    await submit("");
    assert.deepEqual(JSON.parse(posts.at(-1).body).tags, tags);
    category.value = "gameplay";
    message.value = "Stuck near a pillar https://example.invalid/?code=private #invite user@example.invalid";
    await submit("");
    assert.match(notice.textContent, /Report sent/);
    assert.equal(posts.length, 4);
    for (const request of posts) {
      assert.equal(request.url, "../v1/reports");
      assert.equal(request.method, "POST");
      assert.equal(request.mode, "same-origin");
      assert.equal(request.credentials, "omit");
      assert.equal(request.redirect, "error");
      assert.equal(request.referrerPolicy, "no-referrer");
      assert.doesNotMatch(request.body, /private|invite|example\.invalid/);
      const payload = JSON.parse(request.body);
      assert.deepEqual(cleanReport(payload).report, payload);
      assert.deepEqual(payload.context, { route: "/fursan-play/index.html", mode: "Auto", viewport: "390x844" });
    }
    assert.equal(JSON.parse(posts.at(-1).body).category, "gameplay");
  });
  files.get("fursan-play/Build/WebGL.data.part01")[0]++;
  assert.throws(() => verifyUnity(files), /Corrupt Unity part/);
  await writeFile(join(dir, "Build/WebGL.wasm.unityweb"), Buffer.alloc(limit));
  await assert.rejects(packFursanWebgl(dir, out), /oversized/);
  assert.equal((await readFile(join(out, "index.html"), "utf8")), html);
  await writeFile(join(dir, "Build/WebGL.wasm.unityweb"), "compiled");
  await symlink("review.key", join(dir, "TemplateData/unsafe.css"));
  await assert.rejects(packFursanWebgl(dir, out), /regular file/);
});

test("only the standalone player permits WASM and its pinned legacy bootstrap", async () => {
  const get = path => serveSite(new Request(siteOrigin + path), new Set(), async () => new Response("asset"));
  for (const route of ["/fursan", "/fursan/", "/fursan-play", "/fursan-play/"]) {
    const res = await get(route + "?key=private");
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("Location"), "/fursan-play/index.html");
  }
  const policy = (await get("/fursan-play/index.html")).headers.get("content-security-policy");
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval' blob:/);
  assert.doesNotMatch(policy, /script-src [^;]*(?:unsafe-inline|'unsafe-eval'|data:)/);
  const tracked = await readFile(new URL("../public/fursan-play/index.html", import.meta.url), "utf8");
  for (const [, inline] of tracked.matchAll(/<script>([\s\S]+?)<\/script>/g))
    assert(policy.includes("'sha256-" + createHash("sha256").update(inline).digest("base64") + "'"));
  assert.match(policy, /worker-src 'self' blob:/);
  for (const page of ["/", "/library", "/reports.html", "/showcase-fursan.html"])
    assert.doesNotMatch((await get(page)).headers.get("content-security-policy"), /wasm-unsafe-eval|script-src [^;]*unsafe-inline/);
  for (const [file, type] of Object.entries({
    "Build/WebGL.data.part99": "application/octet-stream", "Build/WebGL.wasm.unityweb": "application/octet-stream",
    "Build/fursan-player.js": "application/javascript", "Build/WebGL.loader.js": "application/javascript", "Build/chunks.json": "application/json",
    "TemplateData/cover.jpg": "image/jpeg", "TemplateData/preview.webp": "image/webp",
    "TemplateData/icon.png": "image/png", "TemplateData/logo.ico": "image/x-icon", "TemplateData/style.css": "text/css",
  })) assert.equal((await get("/fursan-play/" + file)).headers.get("Content-Type"), type);
  for (const path of ["Build/.private.json", "Build/a/b.js", "Build/Debug.cs", "Build/review.key",
    "TemplateData/code.js", "Build/WebGL.data.part100", "Build/%2fsecret.js", "index.js"])
    assert.equal((await get("/fursan-play/" + path)).status, 404);
});

test("external play is opt-in and shares a favorite with the showcase across filters", async () => {
  const raw = JSON.parse(await readFile(new URL("../releases/fursan.json", import.meta.url)));
  const item = sanitizeExternal({ ...raw, playUrl: siteOrigin + "/fursan-play/index.html" });
  const grid = html => html.split('id="game-rail">')[1].split("</section>")[0];
  for (const playUrl of [null, "javascript:alert(1)", "https://user@example.invalid/"])
    assert.doesNotMatch(grid(homePage([{ ...item, playUrl }])), /fursan/);
  const page = homePage([item]);
  for (const text of [item.title, item.titleAr, item.genre, item.cover, 'href="./showcase-fursan.html"',
    'href="./fursan-play/index.html"', 'data-fav="showcase:fursan"', ">Play</a>"]) assert(grid(page).includes(text));
  assert.match(page, /Play now/);
  assert.doesNotMatch(page, /In development|Play build/);
  const list = allGames([item]), saved = new Set(["showcase:fursan"]);
  assert.equal(list.length, titles.length + 1);
  assert.deepEqual(filteredGames(list, "fav", saved), [item]);
  assert.match(rail([item], saved), /aria-pressed="true"/);
  for (const key of ["action", "adventure"]) assert(filteredGames(list, key).includes(item));
  for (const key of ["coop", "multiplayer"]) assert(!filteredGames(list, key).includes(item));
});

test("library sync preserves curation and reads current models, related art and future games", async t => {
  const dir = await fixture(t), file = join(dir, "library/catalog.json");
  for (const folder of ["library", "artifacts", "future"]) await mkdir(join(dir, folder));
  const original = JSON.parse(await readFile(new URL("../public/library/catalog.json", import.meta.url)));
  const curated = original.assets.filter(a => a.source !== "arcade");
  await writeFile(file, JSON.stringify({ ...original, assets: [...curated, ...Array(2).fill({ id: "arcade-future", source: "arcade" })] }));
  const game = { ...titles[0], id: "future", model: "./artifacts/future.glb" };
  const model = await exportAsset(titles[0].id), extra = await exportAsset(titles[1].id);
  await writeFile(join(dir, game.model), model.bytes);
  await writeFile(join(dir, "future/props.glb"), extra.bytes);
  const sync = () => syncLibraryGames({ publicDir: dir, games: [game] });
  const counts = await sync();
  assert.equal(counts.total, curated.length + 1);
  const first = await readFile(file, "utf8");
  await sync();
  assert.equal(await readFile(file, "utf8"), first);
  const { assets, templates } = JSON.parse(first);
  assert.deepEqual(assets.slice(0, -1), curated);
  const results = search(prepare(assets), readState("?src=arcade&direct=1&license=mit&tag=arcade-original"));
  assert.equal(results.hits.length, 1);
  const [item] = results.hits;
  assert.equal(item.tris, model.geometry.triangles);
  assert.equal(item.related[0].sha256, digest(extra.bytes).sha256);
  const at = links(item, templates);
  assert.equal(at.thumb, "./covers/future-model.webp");
  assert.equal(at.glb, siteOrigin + "/artifacts/future.glb");
  assert.equal(new URL(at.studio).searchParams.get("assetUrl"), at.glb);
  assert.equal(JSON.parse(agentSnippet(item, templates)).glb, at.glb);
});
