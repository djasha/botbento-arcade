// Serve the same reviewed, portable Pages build under the Arcade hostname.
// Only the public release file set is readable. Never relay browser headers,
// account state, invitation links or query strings to the static host.
import { isPairGame } from "../src/catalog.js";

const upstream = "https://djasha.github.io/botbento-arcade/";
export const siteOrigin = "https://arcade.botbento.com";
const host = siteOrigin + "/";
const files = new Map([
  ["fursan-play/index.html", "text/html; charset=utf-8"],
  ["index.html", "text/html; charset=utf-8"], ["favicon.svg", "image/svg+xml"], ["brand.svg", "image/svg+xml"], ["social.jpg", "image/jpeg"],
  ["sitemap.xml", "application/xml; charset=utf-8"],
  ["llms.txt", "text/plain; charset=utf-8"],
  ["artifacts/manifest.json", "application/json; charset=utf-8"],
  ["releases/catalog.json", "application/json; charset=utf-8"],
  ["library.html", "text/html; charset=utf-8"],
  ["reports.html", "text/html; charset=utf-8"],
  ["library/catalog.json", "application/json; charset=utf-8"],
]);
for (const name of ["iris", "iris-six"]) {
  files.set("models/" + name + ".glb", "model/gltf-binary");
  files.set("models/" + name + ".stl", "model/stl");
  files.set("models/" + name + ".sculta", "text/plain; charset=utf-8");
}
// Textures, skies, scanned props, rigs and motion clips streamed by the games
// that ship art. Flat file names only, so no path can leave the folder.
export const coopModels = { bentokitchen: "chef.glb", turbokart: "pepper.glb", pawsfury: "sculpts.glb", mosslight: "props.glb", starlight: "cast.glb" };
export const artGames = ["ironveil", "ironroad", "wreckforge", "apexgt", "blockzero", ...Object.keys(coopModels)];
const art = new RegExp("^(" + artGames.filter(id => id !== "blockzero").join("|") + ")/(?:tex/)?[a-z0-9][a-zA-Z0-9_-]{0,39}\\.(jpg|webp|hdr|glb|json)$");
const kitchenAudio = /^(bentokitchen)\/(?:door|joy|sigh)\.(wav)$/;
// Exactly one leaf in a pack. Never decode or forward encoded separators.
const fpsArt = /^blockzero\/(?:(?:maps\/[a-z0-9][a-z0-9_-]{0,39}|weapons|tex)\/)?[a-z0-9][a-z0-9_-]{0,63}\.(glb|webp|jpg|hdr|ktx2|json|opus|mp3|wav|woff2|wasm)$/;
const fpsAudio = /^blockzero\/audio\/[a-z0-9][a-z0-9_-]{0,63}\.(opus|mp3|wav|json)$/;
const isArt = name => fpsAudio.test(name) || kitchenAudio.test(name) || art.test(name) || fpsArt.test(name) || name === "blockzero/maps/EXTRA_MAPS_CREDITS.md";
const artTypes = {
  ktx2: "image/ktx2", opus: "audio/ogg; codecs=opus", mp3: "audio/mpeg", wav: "audio/wav", woff2: "font/woff2", wasm: "application/wasm",
  jpg: "image/jpeg", webp: "image/webp", hdr: "application/octet-stream", glb: "model/gltf-binary", json: "application/json; charset=utf-8" };
// Only flat, public Unity output names. Share the template allowlist with the packer.
export function unityAssetType(name) {
  const build = /^fursan-play\/Build\/[\w-]+(?:\.[\w-]+)*\.(js|unityweb|part\d{2}|json)$/.exec(name);
  if (build) return { js: "application/javascript", json: "application/json" }[build[1]] ?? "application/octet-stream";
  const art = /^fursan-play\/TemplateData\/[a-zA-Z0-9][\w-]*\.(jpg|webp|png|css|ico)$/.exec(name);
  if (art) return { jpg: "image/jpeg", webp: "image/webp", png: "image/png", css: "text/css", ico: "image/x-icon" }[art[1]];
}
const mime = (name, games) => {
  if (files.has(name)) return files.get(name);
  if (name.startsWith("fursan-play/")) return unityAssetType(name);
  if (name === "blockzero/maps/EXTRA_MAPS_CREDITS.md") return "text/plain; charset=utf-8";
  if (fpsAudio.test(name) || fpsArt.test(name)) return artTypes[name.split(".").pop()];
  const cover = /^covers\/avif\/([a-z]{2,20})-(?:640|1120|1920)\.avif$/.exec(name);
  if (cover) return games.has(cover[1]) ? "image/avif" : undefined;
  const page = /^games\/([a-z]{2,20})\.html$/.exec(name) ?? /^shots\/([a-z]{2,20})-[1-9](?:-s)?\.webp$/.exec(name);
  if (page) return games.has(page[1]) ? (name.endsWith(".webp") ? "image/webp" : files.get("index.html")) : undefined;
  if (/^showcase-[a-z0-9][a-z0-9-]{1,31}\.html$/.test(name)) return files.get("index.html");
  for (const id of games) {
    if (name === id + ".html" || name === "offline/" + id + ".html") return files.get("index.html");
    if (name === "artifacts/" + id + ".glb") return "model/gltf-binary";
    if (name === "artifacts/" + id + ".zip" && isPairGame(id)) return "application/zip";
    if (name === "covers/" + id + ".webp" || name === "covers/" + id + "-model.webp" || name === "covers/" + id + "-art.webp" ||
        name === "covers/card/" + id + ".webp" || name === "covers/compact/" + id + ".webp") return "image/webp";
  }
  if (/^releases\/[a-z0-9-]{1,48}\.webp$/.test(name)) return "image/webp";
  const streamed = art.exec(name) ?? kitchenAudio.exec(name);
  if (streamed && games.has(streamed[1])) return artTypes[streamed[2]];
  const chunk = /^assets\/[a-zA-Z0-9_.-]{1,96}-[a-zA-Z0-9_-]{8}\.(js|css|woff2)$/.exec(name);
  if (chunk) return { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", woff2: "font/woff2" }[chunk[1]];
};
const unavailable = (status, message, head) => new Response(head ? null : message, {
  status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex",
    "Content-Type": "text/plain; charset=utf-8", ...(status === 405 ? { Allow: "GET, HEAD" } : {}) },
});

const policy = url => "default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'none'; connect-src 'self'"+(url.origin===siteOrigin?"":" ws://"+url.host+" wss://"+url.host)+" blob: https://app.botbento.com https://botbento-arcade.diaasha7.workers.dev wss://botbento-arcade.diaasha7.workers.dev wss://arcade.botbento.com; img-src 'self' data: blob: https://app.botbento.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'self' https://botbento.com https://app.botbento.com";

// The asset library shows previews and fetches direct Objaverse GLBs from the hosts that hold the models.
const libraryPolicy = url => policy(url)
  .replace("connect-src 'self'", "connect-src 'self' https://huggingface.co https://*.hf.co https://api.polyhaven.com https://dl.polyhaven.org")
  .replace("img-src 'self'", "img-src 'self' https://media.sketchfab.com https://cdn.polyhaven.com");

// Unity decompresses in blob workers and compiles WebAssembly in this document only.
// Pin the existing Wave 4 bootstrap until the tracked player is repacked.
const unityPlayPolicy = () => "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; " +
  "script-src 'self' 'wasm-unsafe-eval' blob: 'sha256-yemu21HwtTX5LePV4XQbMLdkarB982NRtKdN4vj9lqk='; worker-src 'self' blob:; " +
  "connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob: data:; " +
  "style-src 'self' 'unsafe-inline'; frame-ancestors 'self' https://botbento.com https://app.botbento.com";

const day = 86400, staleWindow = 7 * day;
const edgePolicy = `public, max-age=${day}, stale-while-revalidate=${staleWindow}`;
const privateResponse = headers => headers.has("Set-Cookie") ||
  /private|no-store|no-cache/i.test(headers.get("Cache-Control")) || headers.get("Vary") === "*";

// Cache API ignores stale-while-revalidate. Retain one copy through the stale
// window and check its age here. The internal TTL never goes to a browser.
async function storeAsset(cache, key, response, hashed) {
  if (response.status !== 200 || privateResponse(response.headers)) return;
  if (!hashed) {
    response.headers.set("Cache-Control", "public, max-age=" + (day + staleWindow));
    response.headers.delete("CDN-Cache-Control");
    response.headers.set("X-Arcade-Saved", String(Date.now()));
  }
  await cache.put(key, response);
}

export async function serveSite(request, games, load = fetch, ctx, assets) {
  const url = new URL(request.url);
  const head = request.method === "HEAD";
  if (request.method !== "GET" && !head) return unavailable(405, "Read only", head);
  // The game documents resolve art and modules relative to the root. Redirect
  // both /game and /game/ there. Browsers carry the original fragment (private
  // lobby or spectator ticket) through without sending it to this worker.
  if (/^\/fursan(?:-play)?\/?$/.test(url.pathname))
    return new Response(null, { status: 307, headers: {
      Location: "/fursan-play/index.html", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
    } });
  const short = /^\/([a-z0-9][a-z0-9-]{0,47})\/?$/.exec(url.pathname);
  // A bare asset directory is still not a file. Only redirect its trailing
  // slash form for a document navigation, never an art or API request.
  if (short && games.has(short[1]) &&
      (!url.pathname.endsWith("/") || request.headers.get("Sec-Fetch-Mode") === "navigate"))
    return new Response(null, {
      status: 307,
      headers: {
        "Location": "/" + short[1] + ".html" + url.search,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  // Each game's page is /games/<game>. Its links start from the Arcade root.
  const page = /^\/games(?:\/([a-z]{2,20}))?(\/|\.html)?$/.exec(url.pathname);
  if (page && (page[2] || !page[1]) && (!page[1] || games.has(page[1])))
    return new Response(null, { status: 308, headers: { Location: page[1] ? "/games/" + page[1] : "/#library", "Cache-Control": "public, max-age=300" } });
  // The library's links are relative, so its short address takes no slash.
  if (url.pathname === "/library/")
    return new Response(null, { status: 308, headers: { Location: "/library" + url.search, "Cache-Control": "public, max-age=300" } });
  // Older play links name the game in the query. Go straight there, so the home page never flashes by.
  const asked = url.pathname === "/" && url.searchParams.get("game");
  if (asked && games.has(asked)) {
    url.searchParams.delete("game");
    return new Response(null, { status: 307, headers: { Location: "/" + asked + ".html" + url.search, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
  const name = page && games.has(page[1]) ? "games/" + page[1] + ".html" :
    url.pathname === "/library" ? "library.html" : url.pathname.slice(1) || "index.html";
  if (name === "robots.txt") return new Response(head ? null :
    "User-agent: *\nDisallow: /v1/\nSitemap: " + host + "sitemap.xml\n# Plain-text guide for AI agents: " + host + "llms.txt\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
  const type = mime(name, games);
  if (!type) return lost();
  const offline = name.startsWith("offline/");
  const html = !offline && name.endsWith(".html");
  const hashed = name.startsWith("assets/");
  const metadata = html || name === "sitemap.xml" || name === "llms.txt";
  // The build hashes the art pack. Only extend browser caching for versioned URLs.
  // The upstream ignores query strings, so keep its short refresh interval.
  const fursanMedia = /^fursan-play\/(?:Build\/(?!chunks\.json$)|TemplateData\/)/.test(name);
  const media = isArt(name) || /^(?:covers|shots|artifacts)\//.test(name) || fursanMedia;
  const versioned = media && /^\?v=[a-f0-9]{16}$/.test(url.search);
  const ttl = hashed ? 31536000 : fursanMedia ? day : isArt(name) ? 3600 : metadata || name === "releases/catalog.json" || name === "fursan-play/Build/chunks.json" ? 60 : 300;
  const browserPolicy = "public, max-age=" + (versioned ? 2592000 : ttl) + (hashed ? ", immutable" : "");
  const publicRead = (!url.search || versioned) && !["Cookie", "Authorization", "Range"].some(h => request.headers.has(h));
  const cache = !assets && ctx?.waitUntil && !head && (hashed || media) && publicRead && globalThis.caches?.default;
  // Only a strict release digest may select a separate namespace. Neither the
  // browser request, its headers nor a query string becomes a cache key.
  const key = cache && new Request(url.origin + "/__arcade/" + (versioned ? url.search.slice(3) + "/" : "") + name);
  try {
    if (cache) {
      const hit = await cache.match(key).catch(() => null);
      if (hit?.status === 200 && !privateResponse(hit.headers)) {
        const age = (Date.now() - Number(hit.headers.get("X-Arcade-Saved"))) / 1000;
        if (hashed || age < day + staleWindow) {
          if (!hashed && age >= day) {
            ctx.waitUntil(readAsset().then(res => storeAsset(cache, key, res, hashed)).catch(() => {}));
          }
          const response = new Response(hit.body, hit);
          response.headers.delete("X-Arcade-Saved");
          response.headers.set("Cache-Control", browserPolicy);
          if (media) response.headers.set("CDN-Cache-Control", edgePolicy);
          return response;
        }
      }
    }
    const response = await readAsset();
    if (cache && response.status === 200 && !privateResponse(response.headers)) {
      ctx.waitUntil(storeAsset(cache, key, response.clone(), hashed).catch(() => {}));
    }
    return response;
  } catch {
    return unavailable(503, "Arcade unavailable. Please try again shortly.", head);
  }

  // Someone who follows an old link gets a page with a way on. Scripts and pictures get a short answer.
  async function lost() {
    const plain = unavailable(404, "Page not found", head);
    if (request.headers.get("Sec-Fetch-Dest") !== "document" && !/\btext\/html\b/.test(request.headers.get("Accept") ?? "")) return plain;
    try {
      const page = await (assets ? assets.fetch(new Request(host + "404.html")) : load(upstream + "404.html", { redirect: "manual" }));
      if (page.status !== 200 && page.status !== 404 || !/^text\/html\b/.test(page.headers.get("Content-Type") ?? "")) return plain;
      return new Response(head ? null : (await page.text()).replaceAll(upstream, url.origin + "/"), { status: 404, headers: {
        "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex",
        "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": policy(url) } });
    } catch { return plain; }
  }
  async function readAsset() {
    const init = { method: request.method, redirect: "manual" };
    const result = assets ? await assets.fetch(new Request(host + name, init)) : await load(upstream + name, {
      ...init, cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": ttl, "300-599": 0 } },
    });
    const page = result.headers.get("content-type")?.split(";")[0].trim() === "text/html";
    if (result.status !== 200 || (offline ? !page : !html && page)) {
      return result.status === 404 ? unavailable(404, "File not found", head)
        : unavailable(502, "Arcade unavailable. Please try again shortly.", head);
    }
    const output = head ? null : metadata ? (await result.text()).replaceAll(upstream, host) : result.body;
    const headers = new Headers({
      "Content-Type": type, "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": privateResponse(result.headers) ? "no-store" : browserPolicy,
    });
    if (media && publicRead && !privateResponse(result.headers)) headers.set("CDN-Cache-Control", edgePolicy);
    if (offline) {
      headers.set("Content-Disposition", 'attachment; filename="' + name.slice("offline/".length) + '"');
      headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox");
      headers.set("X-Robots-Tag", "noindex");
      headers.set("Access-Control-Allow-Origin", "*");
    }
    if (html) {
      // GLTFLoader reads textures packed inside a GLB back through blob: URLs.
      headers.set("Content-Security-Policy", (name === "fursan-play/index.html" ? unityPlayPolicy : name === "library.html" ? libraryPolicy : policy)(url));
      if (url.origin !== siteOrigin || url.search) headers.set("X-Robots-Tag", "noindex, follow");
      // The team's inbox. Its data needs a token, and the page itself stays out of search.
      if (name === "reports.html") headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    if (name === "llms.txt" || name.startsWith("artifacts/") || name.startsWith("models/") || name.startsWith("covers/") || name.startsWith("releases/") || name.startsWith("library/"))
      headers.set("Access-Control-Allow-Origin", "*");
    return new Response(output, { headers });
  }
}
