import { readFile, writeFile } from "node:fs/promises";
import { titles as collection, featured } from "../src/catalog.js";

import { sanitizeExternal } from "../src/releases.js";

const directory = new URL("../dist/", import.meta.url);
const base = new URL(process.env.ARCADE_SITE_URL || "https://djasha.github.io/botbento-arcade/");
if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash || !base.pathname.endsWith("/"))
  throw Error("ARCADE_SITE_URL must be a public HTTPS directory ending in /");
const template = (await readFile(new URL("index.html",directory),"utf8"))
  .replace(/<title>.*?<\/title>\s*/g, "")
  .replace(/<meta (?:property="og:[^"]+"|name="description") [^>]*>\s*/g, "");
const esc = value => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const absolute = path => new URL(path,base).href;
const links = collection.map(g=>'<li><a href="./'+g.id+'.html">'+esc(g.title)+'</a> · '+esc(g.intro)+'</li>').join("");
const pages = [];
const lastmod = new Date().toISOString().slice(0, 10);

for (const game of [null,...collection]) {
  const file = game ? game.id+".html" : "index.html";
  const url = absolute(game ? file : "./");
  const title = game ? game.title+" · "+game.genre+" · BotBento Arcade" : "BotBento Arcade · Play and remix 3D games";
  const description = game?.description || `Drift through plasma rings, carve a glacier, light a floating garden, race a glider, run the rooftops or brave a storm at sea. Play ${collection.length} original 3D games with touch controls, automatic leaderboards and reusable models in BotBento.`;
  const art=game || featured;
  const image = absolute(art.cover);
  const details = game ? {
    "@type":["VideoGame","WebApplication"], applicationCategory:"GameApplication",
    name:game.title,genre:game.genre,gamePlatform:"Web browser",operatingSystem:"Any",
    isAccessibleForFree:true,
    browserRequirements:game.id==="lantern"?"JavaScript, optional WebGL 2":"WebGL 2 and JavaScript",image,screenshot:image,
    keywords:[game.genre,"3D game","WebGL","BotBento Arcade",...game.tools,...game.models].join(", "),
    offers:{"@type":"Offer",price:"0",priceCurrency:"USD"},
    author:{"@type":"Organization",name:game.creator,url:absolute("./")},
    isPartOf:{"@type":"CollectionPage",name:"BotBento Arcade",url:absolute("./")},
    sameAs:game.project,
    playMode: game.id==="lantern"?["https://schema.org/SinglePlayer"]:["https://schema.org/SinglePlayer","https://schema.org/MultiPlayer"],
    license:"https://github.com/djasha/botbento-arcade/blob/main/LICENSE",
  } : {
    "@type":"CollectionPage", name:"BotBento Arcade",image,
    isPartOf:{"@type":"WebSite",name:"BotBento Arcade",url:absolute("./")},
    mainEntity:{"@type":"ItemList",numberOfItems:collection.length,itemListElement:collection.map((g,i)=>({
      "@type":"ListItem",position:i+1,name:g.title,url:absolute(g.id+".html"),
    }))},
  };
  const schema = JSON.stringify({"@context":"https://schema.org",...details,url,description}).replaceAll("<","\\u003c");
  const tags = [
    '<title>'+esc(title)+'</title>',
    '<meta name="description" content="'+esc(description)+'">',
    '<link rel="canonical" href="'+esc(url)+'">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="BotBento Arcade">',
    '<meta property="og:url" content="'+esc(url)+'">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<script type="application/ld+json">'+schema+'</script>',
  ];
  for(const [key,value] of Object.entries({title,description,image,"image:alt":art.assetName+" in "+art.title})){
    tags.push('<meta property="og:'+key+'" content="'+esc(value)+'">');
    tags.push('<meta name="twitter:'+key+'" content="'+esc(value)+'">');
  }
  const heading = game?.title || "BotBento Arcade";
  const intro = '<section class="wrap initial"><h1>'+esc(heading)+'</h1><p>'+esc(description)+'</p>'+
    (game?'<p>'+esc(game.objective)+'</p><a href="./">Back to arcade</a>':'<ul>'+links+'</ul>')+'</section>';
  const html = template.replace("</head>",()=>tags.join("\n")+"\n</head>")
    .replace('<main id="app"></main>',()=>'<main id="app">'+intro+'</main>');
  await writeFile(new URL(file,directory),html);
  pages.push({ url, priority: game ? "0.8" : "1.0" });
}
// Release cards have individual, crawlable pages even before there is a public build.
const catalog = JSON.parse(await readFile(new URL("releases/catalog.json", directory), "utf8"));
const studios = catalog.external.map(sanitizeExternal);
for (const item of studios) {
  if (!item) throw Error("Cannot generate a page from an invalid project");
  const file = "showcase-" + item.id + ".html";
  const url = absolute(file);
  const title = item.title + " · BotBento Arcade";
  const schema = JSON.stringify({
    "@context": "https://schema.org", "@type": "VideoGame", name: item.title,
    ...(item.titleAr ? { alternateName: item.titleAr } : {}),
    url, author: { "@type": "Organization", name: item.creator }, genre: item.genre,
    description: item.description, version: item.version, image: absolute(item.cover),
    screenshot: item.gallery.map(s => absolute(s.url)),
    ...(item.releasedAt ? { dateModified: item.releasedAt } : {}),
  }).replaceAll("<", "\\u003c");
  const shots = item.gallery.map((s,i) =>
    `<figure><a href="${esc(s.url)}"><img src="${esc(s.url)}" alt="${esc(s.caption)}" loading="lazy"></a>
      <figcaption><span>${String(i+1).padStart(2,"0")}</span>${esc(s.caption)}</figcaption></figure>`).join("");
  const html = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(item.description)}">
<link rel="icon" href="./favicon.svg"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(item.tagline || item.description)}">
<meta property="og:image" content="${esc(absolute(item.cover))}"><meta property="og:image:alt" content="${esc(item.coverAlt)}">
<meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${schema}</script>
<style>
*{box-sizing:border-box}body{margin:0;background:#141410;color:#fff7e4;font:17px/1.55 system-ui,sans-serif;--gold:#edc27b}
main,nav{margin:auto;width:min(92%,1312px)}a{color:inherit;text-decoration:none}a:hover{color:var(--gold)}
nav,footer,.row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
nav,footer{padding:24px 0;font-size:15px}nav,section{border-bottom:1px solid #ffffff24}
header{display:grid;grid-template-columns:1.1fr 1fr;gap:clamp(24px,5vw,84px);align-items:center;padding:clamp(20px,4vw,62px) 0}
img{display:block;width:100%;border-radius:4px}h1,h2,h3,p,figure{margin:0}h1,h2{font:normal clamp(44px,5vw,88px)/1.03 Georgia,serif;letter-spacing:-.04em}
h1{margin:20px 0 12px;text-wrap:balance}h2{font-size:clamp(32px,4vw,54px)}h3{font-size:20px}
h1+p{font-size:clamp(22px,2.2vw,36px);line-height:1.55;color:var(--gold);text-align:left}
small,figcaption span{color:var(--gold);font:600 12px/1.5 ui-monospace,monospace;letter-spacing:.09em;text-transform:uppercase}
p,li,figcaption,footer{color:#d1cabb}.lead{margin:28px 0 16px;color:#fff7e4;font:normal clamp(22px,2.1vw,33px)/1.24 Georgia,serif}
.row{margin-top:28px;justify-content:flex-start}.row a{border:1px solid #edc27ba8;border-radius:30px;padding:10px 20px;font-weight:600;font-size:15px}
.row a:first-child{background:var(--gold);color:#201e16}section{padding:40px 0}
#views{border-top:1px solid #ffffff24}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:34px 20px;margin-top:28px}
figcaption{font-size:15px;padding:12px 0 0}figcaption span{margin-right:12px}
.meta{display:grid;grid-template-columns:1fr 1.5fr;gap:32px}li{margin-bottom:10px}ul{padding-left:1.15em}
@media(max-width:760px){header,.grid,.meta{grid-template-columns:1fr}nav{padding:16px 0}header img{max-height:52vh;object-fit:contain}section{padding:28px 0}}
</style></head><body>
<nav><a href="./"><strong>BotBento</strong> Arcade</a><a href="./#featured">All projects ↗</a></nav>
<main><header><img fetchpriority="high" src="${esc(item.cover)}" alt="${esc(item.coverAlt)}">
<div><small>${esc(item.genre)} &nbsp; / &nbsp; ${esc(item.status)}</small>
<h1>${esc(item.title)}</h1><p lang="ar" dir="rtl">${esc(item.titleAr)}</p>
<p class="lead">${esc(item.tagline)}</p><p>${esc(item.description)}</p>
<div class="row">${item.playUrl ? '<a href="'+esc(item.playUrl)+'">Play now</a>' : ''}
${shots ? '<a href="#views">View screenshots ↓</a>' : ''}<a href="#notes">Release notes</a></div></div></header>
${shots ? '<section id="views"><h2>Inside the game</h2><div class="grid">'+shots+'</div></section>' : ''}
<section class="meta" id="notes"><div><small>${esc(item.releasedAt)}</small><h2>v${esc(item.version)}</h2>
<p>${esc(item.creator)}</p><p>${esc(item.engine)}</p></div>
<div>${(item.changelog[0]?.sections ?? [{title:"Highlights",items:item.highlights}]).map(s =>
  '<h3>'+esc(s.title)+'</h3><ul>'+s.items.map(v=>'<li>'+esc(v)+'</li>').join("")+'</ul>').join("")}</div></section>
<footer><a href="./">← Back to Arcade</a><a href="https://app.botbento.com/projects">Browse BotBento projects ↗</a></footer></main></body></html>`;
  await writeFile(new URL(file, directory), html);
  pages.push({url, priority:"0.7", updated:item.releasedAt});
}
await writeFile(new URL("sitemap.xml",directory),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
  pages.map(({url,priority,updated})=>'<url><loc>'+esc(url)+'</loc><lastmod>'+(updated||lastmod)+'</lastmod><priority>'+priority+'</priority></url>').join("\n")+'\n</urlset>\n');

const llmsLines = [
  "# BotBento Arcade",
  "",
  "> Playable 3D browser games with touch & keyboard controls, quick automatic verified leaderboards, live multiplayer rooms, and reusable glTF 2.0 3D models. Built for BotBento.",
  "",
  "## Hubs & Machine Discovery",
  "- Arcade home: " + absolute("./"),
  "- Machine-readable JSON catalog: " + absolute("artifacts/manifest.json"),
  "- Live releases & changelogs feed: " + absolute("releases/catalog.json"),
  "- XML Sitemap: " + absolute("sitemap.xml"),
  "- BotBento Public Projects & Arcade Gallery: https://app.botbento.com/arcade",
  "- BotBento Instant Tools: https://app.botbento.com/tools",
  "- Open source repository (MIT): https://github.com/djasha/botbento-arcade",
  "",
  "## Playable 3D Games",
  ...collection.flatMap(g => [
    `- [${g.title}](${absolute(g.id + ".html")}) (${g.genre}): ${g.description}`,
    `  - BotBento project & remix: ${g.project}`,
    `  - Reusable 3D model (${g.assetName}, glTF 2.0 GLB): ${absolute("artifacts/" + g.id + ".glb")}`,
    `  - Source directory: ${g.source}`,
  ]),
  "",
  "## Studio previews",
  ...studios.map(s => "- [" + s.title + "](" + absolute("showcase-" + s.id + ".html") + ") · " + s.status + " · " + s.creator),
  "",
  "## Notes for Agents",
  "- Each game is individually playable, shareable, and remixable without downloading a bulk archive.",
  "- Read `artifacts/manifest.json` for checksums, triangle counts, controls, and per-game remix metadata.",
  "",
];
await writeFile(new URL("llms.txt",directory),llmsLines.join("\n"));
await writeFile(new URL("robots.txt",directory),
  "User-agent: *\nDisallow: /v1/\nSitemap: " + absolute("sitemap.xml") + "\n# Plain-text guide for AI agents: " + absolute("llms.txt") + "\n");
