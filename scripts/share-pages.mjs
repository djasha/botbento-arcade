import { readFile, writeFile } from "node:fs/promises";
import { titles as collection, featured } from "../src/catalog.js";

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
await writeFile(new URL("sitemap.xml",directory),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
  pages.map(({url,priority})=>'<url><loc>'+esc(url)+'</loc><lastmod>'+lastmod+'</lastmod><priority>'+priority+'</priority></url>').join("\n")+'\n</urlset>\n');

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
  "## Notes for Agents",
  "- Each game is individually playable, shareable, and remixable without downloading a bulk archive.",
  "- Read `artifacts/manifest.json` for checksums, triangle counts, controls, and per-game remix metadata.",
  "",
];
await writeFile(new URL("llms.txt",directory),llmsLines.join("\n"));
await writeFile(new URL("robots.txt",directory),
  "User-agent: *\nDisallow: /v1/\nSitemap: " + absolute("sitemap.xml") + "\n# Plain-text guide for AI agents: " + absolute("llms.txt") + "\n");
