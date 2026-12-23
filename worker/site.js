// Serve the same reviewed, portable Pages build under the Arcade hostname.
// Only the public release file set is readable. Never relay browser headers,
// account state, invitation links or query strings to the static host.
const upstream = "https://djasha.github.io/botbento-arcade/";
export const siteOrigin = "https://arcade.botbento.com";
const host = siteOrigin + "/";
const files = new Map([
  ["index.html", "text/html; charset=utf-8"], ["favicon.svg", "image/svg+xml"],
  ["sitemap.xml", "application/xml; charset=utf-8"],
  ["llms.txt", "text/plain; charset=utf-8"],
  ["artifacts/manifest.json", "application/json; charset=utf-8"],
  ["releases/catalog.json", "application/json; charset=utf-8"],
]);
for (const name of ["iris", "iris-six"]) {
  files.set("models/" + name + ".glb", "model/gltf-binary");
  files.set("models/" + name + ".stl", "model/stl");
  files.set("models/" + name + ".sculta", "text/plain; charset=utf-8");
}
// Textures, skies, scanned props, rigs and motion clips streamed by the games
// that ship art. Flat, lowercase names only, so no path can leave the folder.
export const artGames = ["ironveil", "ironroad", "wreckforge", "apexgt"];
const art = new RegExp("^(" + artGames.join("|") + ")/(?:tex/)?[a-z0-9_]{1,40}\\.(jpg|webp|hdr|glb|json)$");
// Block Zero publishes per-map packs rather than flat art folders.
const fpsArt = /^blockzero\/maps\/(?:testsite|depot|skydeck)\/(?:world\.glb|collision\.glb|sky\.webp|preview\.webp|manifest\.json|navmesh\.json)$/;
const isArt = name => art.test(name) || fpsArt.test(name);
const artTypes = { jpg: "image/jpeg", webp: "image/webp", hdr: "application/octet-stream", glb: "model/gltf-binary", json: "application/json; charset=utf-8" };
const mime = (name, games) => {
  if (files.has(name)) return files.get(name);
  if (name === "blockzero/maps/EXTRA_MAPS_CREDITS.md") return "text/plain; charset=utf-8";
  if (fpsArt.test(name)) return artTypes[name.split(".").pop()];
  if (/^showcase-[a-z0-9][a-z0-9-]{1,31}\.html$/.test(name)) return files.get("index.html");
  for (const id of games) {
    if (name === id + ".html" || name === "offline/" + id + ".html") return files.get("index.html");
    if (name === "artifacts/" + id + ".glb") return "model/gltf-binary";
    if (name === "covers/" + id + ".webp" || name === "covers/" + id + "-model.webp") return "image/webp";
  }
  if (/^releases\/[a-z0-9-]{1,48}\.webp$/.test(name)) return "image/webp";
  const streamed = art.exec(name);
  if (streamed && games.has(streamed[1])) return artTypes[streamed[2]];
  const chunk = /^assets\/[a-zA-Z0-9_.-]{1,96}-[a-zA-Z0-9_-]{8}\.(js|css)$/.exec(name);
  if (chunk) return chunk[1] === "js" ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8";
};
const unavailable = (status, message, head) => new Response(head ? null : message, {
  status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex",
    "Content-Type": "text/plain; charset=utf-8", ...(status === 405 ? { Allow: "GET, HEAD" } : {}) },
});

export async function serveSite(request, games, load = fetch) {
  const url = new URL(request.url);
  const head = request.method === "HEAD";
  if (request.method !== "GET" && !head) return unavailable(405, "Read only", head);
  const name = url.pathname.slice(1) || "index.html";
  if (name === "robots.txt") return new Response(head ? null :
    "User-agent: *\nDisallow: /v1/\nSitemap: " + host + "sitemap.xml\n# Plain-text guide for AI agents: " + host + "llms.txt\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
  const type = mime(name, games);
  if (!type) return unavailable(404, "Page not found", head);
  const offline = name.startsWith("offline/");
  const html = !offline && name.endsWith(".html");
  const hashed = name.startsWith("assets/");
  const metadata = html || name === "sitemap.xml" || name === "llms.txt";
  // The build hashes the art pack. Only extend browser caching for versioned URLs.
  // The upstream ignores query strings, so keep its short refresh interval.
  const versioned = isArt(name) && /^\?v=[a-f0-9]{16}$/.test(url.search);
  const ttl = hashed ? 31536000 : isArt(name) ? 3600 : metadata || name === "releases/catalog.json" ? 60 : 300;
  try {
    const result = await load(upstream + name, {
      method: request.method, redirect: "manual", cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": ttl, "300-599": 0 } },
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
      "Cache-Control": "public, max-age=" + (versioned ? 2592000 : ttl) + (hashed ? ", immutable" : ""),
    });
    if (offline) {
      headers.set("Content-Disposition", 'attachment; filename="' + name.slice("offline/".length) + '"');
      headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox");
      headers.set("X-Robots-Tag", "noindex");
      headers.set("Access-Control-Allow-Origin", "*");
    }
    if (html) {
      // GLTFLoader reads textures packed inside a GLB back through blob: URLs.
      headers.set("Content-Security-Policy", "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; connect-src 'self' blob: https://app.botbento.com https://botbento-arcade.diaasha7.workers.dev wss://botbento-arcade.diaasha7.workers.dev wss://arcade.botbento.com; img-src 'self' data: blob: https://app.botbento.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'self' https://botbento.com https://app.botbento.com");
      if (url.origin !== siteOrigin || url.search) headers.set("X-Robots-Tag", "noindex, follow");
    }
    if (name === "llms.txt" || name.startsWith("artifacts/") || name.startsWith("models/") || name.startsWith("covers/") || name.startsWith("releases/"))
      headers.set("Access-Control-Allow-Origin", "*");
    return new Response(output, { headers });
  } catch {
    return unavailable(503, "Arcade unavailable. Please try again shortly.", head);
  }
}
