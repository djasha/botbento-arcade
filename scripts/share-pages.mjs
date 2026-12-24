import { readdir, readFile, writeFile } from "node:fs/promises";
import { titles as collection, featured } from "../src/catalog.js";
import { brand, coverSet, heroSizes } from "../src/brand.js";

import { sanitizeExternal } from "../src/releases.js";

const directory = new URL("../dist/", import.meta.url);
const base = new URL(process.env.ARCADE_SITE_URL || "https://djasha.github.io/botbento-arcade/");
if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash || !base.pathname.endsWith("/"))
  throw Error("ARCADE_SITE_URL must be a public HTTPS directory ending in /");
const template = (await readFile(new URL("index.html",directory),"utf8"))
  .replace(/<title>.*?<\/title>\s*/g, "")
  .replace(/<meta (?:property="og:[^"]+"|name="description") [^>]*>\s*/g, "");
const esc = value => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const day = value => { const date = new Date(value + "T12:00:00Z"); return isNaN(date) ? value || "" : date.toLocaleDateString("en-GB", { day:"numeric", month:"short", year:"numeric", timeZone:"UTC" }); };
const absolute = path => new URL(path,base).href;
const links = collection.map(g=>'<li><a href="./'+g.id+'.html">'+esc(g.title)+'</a> · '+esc(g.intro)+'</li>').join("");
const pages = [];
const font = (await readdir(new URL("assets/", directory))).find(name => /^manrope-latin-.+\.woff2$/.test(name));
if (!font) throw Error("The build has no Manrope file");
const lastmod = new Date().toISOString().slice(0, 10);

for (const game of [null,...collection]) {
  const file = game ? game.id+".html" : "index.html";
  const url = absolute(game ? file : "./");
  const title = game ? game.title+" · "+game.genre+" · BotBento Arcade" : "BotBento Arcade · Play and remix 3D games";
  const description = game?.description || `Drift through plasma rings, carve a glacier, light a floating garden, race a glider, run the rooftops or brave a storm at sea. Play ${collection.length} original 3D games with touch controls, automatic leaderboards and reusable models in BotBento.`;
  const art=game || featured;
  const image = absolute(game ? art.cover : "social.jpg");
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
    // The picture people see first. Ask for it before the scripts arrive.
    ...(game ? [] : ['<link rel="preload" as="image" fetchpriority="high" href="'+esc(featured.cover)+'" imagesrcset="'+esc(coverSet(featured.id, featured.cover))+'" imagesizes="'+esc(heroSizes)+'">']),
  ];
  for(const [key,value] of Object.entries({title,description,image,"image:alt":game?art.assetName+" in "+art.title:"BotBento Arcade, with five of its 3D games"})){
    tags.push('<meta property="og:'+key+'" content="'+esc(value)+'">');
    tags.push('<meta name="twitter:'+key+'" content="'+esc(value)+'">');
  }
  const heading = game?.title || "BotBento Arcade";
  const intro = '<section class="initial">'+brand+'<h1>'+esc(heading)+'</h1><p>'+esc(description)+'</p>'+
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
  const shots = item.gallery.map(s =>
    `<figure><a href="${esc(s.url)}"><img src="${esc(s.url)}" alt="${esc(s.caption)}" loading="lazy"></a>
      <figcaption>${esc(s.caption)}</figcaption></figure>`).join("");
  const html = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(item.description)}">
<link rel="icon" href="./favicon.svg"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(item.tagline || item.description)}">
<meta property="og:image" content="${esc(absolute(item.cover))}"><meta property="og:image:alt" content="${esc(item.coverAlt)}">
<meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${schema}</script>
<style>
@font-face{font-family:Manrope;font-weight:200 800;font-display:swap;src:url("./assets/${font}") format("woff2")}
*{box-sizing:border-box}body{margin:0;background:#12100e;color:#f6f1e9;font:17px/1.55 Manrope,Inter,system-ui,sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased;color-scheme:dark}
main,nav{margin:auto;max-width:1560px;padding-inline:clamp(16px,3.3vw,48px)}a{color:inherit;text-decoration:none}
:focus-visible{outline:3px solid #cf0;outline-offset:4px}
nav,footer,.row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}nav,footer{justify-content:space-between;min-height:88px;font-size:15px;font-weight:600;color:#c6bcae}
nav img{display:block;width:auto;height:36px}
header{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);align-items:center;padding:14px;border-radius:28px;background:#1b1815}
img{display:block;width:100%}header>img{border-radius:20px}header>div{padding:20px clamp(16px,2.6vw,44px)}
h1,h2,h3,p,figure{margin:0}h1,h2{font-weight:700;line-height:1;letter-spacing:-.052em;text-wrap:balance}
h1{margin:12px 0 10px;font-size:clamp(36px,3.7vw,62px)}h2{font-size:clamp(32px,3.5vw,54px)}h3{margin-bottom:10px;font-size:20px;letter-spacing:-.03em}
h1+p{width:fit-content;font-size:clamp(22px,2vw,32px);line-height:1.5}
small{font-size:15px;font-weight:600;color:#aca194}p,li,figcaption{color:#c6bcae}
.lead{margin:20px 0 12px;font-size:clamp(19px,1.5vw,24px);line-height:1.35;color:#f6f1e9}
.row{margin-top:26px}.row a{display:inline-flex;align-items:center;min-height:46px;padding:0 20px;border-radius:99px;background:#2a251f;font-size:15px;font-weight:680}
.row a:first-child{background:#cf0;color:#17181c}
section{padding-top:clamp(52px,6vw,96px)}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 16px;margin-top:26px}
figure img{border-radius:24px}figcaption{padding:12px 4px 0;font-size:15px}
.meta{display:grid;grid-template-columns:1fr 1.6fr;gap:32px;margin-bottom:clamp(40px,5vw,72px)}.meta h2{margin:8px 0 14px}li{margin-bottom:10px}ul{margin:0 0 24px;padding-left:1.15em}li::marker{color:#cf0}
@media(hover:hover){nav a:hover,footer a:hover{color:#f6f1e9}.row a:hover{background:#383129}.row a:first-child:hover{background:#d9ff40}}
@media(max-width:900px){header,.meta{grid-template-columns:minmax(0,1fr)}header{padding:10px;border-radius:22px}header>div{padding:20px 10px 10px}header>img{border-radius:14px}.grid{gap:20px 10px}figure img{border-radius:14px}}
@media(max-width:560px){nav{min-height:68px}nav img{height:28px}.grid{grid-template-columns:minmax(0,1fr)}}
</style></head><body>
<nav>${brand}<a href="./#featured">All projects</a></nav>
<main><header><img fetchpriority="high" src="${esc(item.cover)}" alt="${esc(item.coverAlt)}">
<div><small>${esc(item.genre)}, ${esc(item.status[0].toLowerCase()+item.status.slice(1))}</small>
<h1>${esc(item.title).replaceAll("-","&#8209;")}</h1><p lang="ar" dir="rtl">${esc(item.titleAr)}</p>
<p class="lead">${esc(item.tagline)}</p><p>${esc(item.description)}</p>
<div class="row">${item.playUrl ? '<a href="'+esc(item.playUrl)+'">Play now</a>' : ''}
${shots ? '<a href="#views">View screenshots</a>' : ''}<a href="#notes">Release notes</a></div></div></header>
${shots ? '<section id="views"><h2>Inside the game</h2><div class="grid">'+shots+'</div></section>' : ''}
<section class="meta" id="notes"><div><small>${esc(day(item.releasedAt))}</small><h2>v${esc(item.version)}</h2>
<p>${esc(item.creator)}</p><p>${esc(item.engine)}</p></div>
<div>${(item.changelog[0]?.sections ?? [{title:"Highlights",items:item.highlights}]).map(s =>
  '<h3>'+esc(s.title)+'</h3><ul>'+s.items.map(v=>'<li>'+esc(v)+'</li>').join("")+'</ul>').join("")}</div></section>
<footer><a href="./">Back to Arcade</a><a href="https://app.botbento.com/projects">BotBento projects</a></footer></main></body></html>`;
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
