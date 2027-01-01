import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { offlinePolicy as policy } from "../src/game-file.js";
import { collection, editionCode } from "../src/catalog.js";
import { opening } from "../src/lantern/board.js";
import { documentFor } from "../src/lantern/portable.js";

const safe = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const worlds = "import.meta.glob('./games/*/index.js')";
const world = /\/src\/games\/([^/]+)\/index\.js$/;

// The website loads each world on demand. A single file has to carry its world
// inline, so narrow the loader to one game before Vite expands the glob.
const only = id => ({
  name: "arcade-single-world", enforce: "pre",
  transform(code, file) {
    if (!file.replaceAll("\\", "/").endsWith("/src/scene.js")) return;
    assert.equal(code.split(worlds).length, 2, "Expected one world loader in src/scene.js");
    return { code: code.replace(worlds, `{ './games/${id}/index.js': () => import('./games/${id}/index.js') }`), map: null };
  },
});

// Bundle the player with one world. The procedural worlds are code, including
// the model builders. Scanned art stays on the site and has built-in stand-ins.
export async function soloBundle(id, models) {
  const built = await build({
    configFile: false, envDir: false, publicDir: false, logLevel: "error", plugins: [only(id)],
    define: { __SOLO_OPTICS__: JSON.stringify(models), __SOLO_GAME__: JSON.stringify(id) },
    build: {
      target: "es2022", write: false, minify: true, cssCodeSplit: false,
      lib: { entry: "src/solo.js", name: "ArcadeSolo", formats: ["iife"] },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const {output} = Array.isArray(built) ? built[0] : built;
  const chunks = output.filter(x => x.type === "chunk");
  const styles = output.filter(x => x.fileName.endsWith(".css"));
  assert.equal(chunks.length, 1, "The portable player must include every chunk");
  assert.equal(styles.length, 1, "The portable player needs its own stylesheet");
  const included = Object.keys(chunks[0].modules).map(name => world.exec(name.replaceAll("\\", "/"))?.[1]).filter(Boolean);
  assert.deepEqual(included, [id], "A portable game must include only its own world");
  const js = chunks[0].code;
  const css = String(styles[0].source);
  assert(!/<\/script[\s>]/i.test(js) && !/<\/style[\s>]/i.test(css));
  return { js, css };
}

// Runs inside a packed page. It unpacks the game, whose checksum gzip verifies, and starts it as an
// ordinary inline script with the same edition, so the game cannot tell that it was ever packed.
const unpack = `(async(tag,data)=>{try{
const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
const code=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
const game=document.createElement("script");
Object.assign(game.dataset,tag.dataset);game.textContent=code;tag.after(game);
}catch(error){document.getElementById("app").textContent="This game could not be unpacked. Please open it in a current browser.";throw error}
})(document.currentScript,"`;

/** The same single-file page with its script stored as gzip. Nothing about the game changes, only how it is written down. */
export function compactPage(html) {
  const [, head, code, tail] = /^([^]*?<script data-race="[^"]+" data-finish="[^"]+">)([^]*)(<\/script>[^]*)$/.exec(html) ?? [];
  assert(code && !code.includes("</script"), "A portable page must hold one game script");
  const packed = gzipSync(code, { level: 9 });
  packed[9] = 255;   // the system that wrote it, which would make the page differ between machines
  return head + unpack + packed.toString("base64") + '")' + tail;
}

// Each file includes only the selected game's world and poster.
export async function standalones(files, { inspect } = {}) {
  const models = Object.fromEntries(["iris", "iris-six"].map(name =>
    [name, files["public/models/"+name+".glb"].toString("base64")]));
  const license = "<template id=\"credits\">"+safe(files.LICENSE)+"\n"+safe(files["THIRD_PARTY.md"])+"</template>";
  const products = {};
  for (const game of collection) {
    const { js, css } = await soloBundle(game.id, models);
    const source = "data:image/webp;base64," + files["public/covers/"+game.id+".webp"].toString("base64");
    const finish = editionCode({difficulty:"standard",accent:game.accent});
    let page = `<!doctype html><html lang="en"><head><meta charset="utf-8">${policy}
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${safe(game.title)} · BotBento Arcade</title><style>${css}</style></head>
<body>${license}<img hidden id="cover" src="${source}" alt="">
<main id="app"></main><dialog id="sheet" aria-labelledby="sheet-title"></dialog>
<div id="toast" role="status" aria-live="polite" hidden></div>
<script data-race="${game.id}" data-finish="${finish}">${js}</script></body></html>`;
    if (inspect) inspect("offline/" + game.id + ".html", page);
    // Compress the large arena and the pocket racer after plaintext
    // inspection. The budget below still checks each actual shipped file.
    if (game.id === "blockzero" || game.id === "crumbcircuit") page = compactPage(page);
    products[game.id] = Buffer.from(page);
  }
  const lantern = documentFor(opening, await readFile(".studio-dist/lantern.js","utf8"));
  products.lantern = Buffer.from(lantern);
  for(const [id,file] of Object.entries(products)) {
    assert(file.length < 2500000, id + " exceeds the single-file size budget: " + file.length + " bytes");
    assert.equal(file.toString().match(/<\/script>/gi)?.length, 1);
  }
  return products;
}
