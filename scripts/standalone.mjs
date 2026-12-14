import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { build } from "vite";
import { collection, editionCode } from "../src/catalog.js";
import { opening } from "../src/lantern/board.js";
import { documentFor } from "../src/lantern/portable.js";

const safe = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Bundle the renderer once. Only the selected game's poster is included in
// each file. The procedural worlds are code, including the model builders.
export async function standalones(files) {
  const models = Object.fromEntries(["iris", "iris-six"].map(name =>
    [name, files["public/models/"+name+".glb"].toString("base64")]));
  const built = await build({
    configFile: false, envDir: false, publicDir: false, logLevel: "error",
    define: { __SOLO_OPTICS__: JSON.stringify(models) },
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
  const js = chunks[0].code;
  const css = String(styles[0].source);
  assert(!/<\/script[\s>]/i.test(js) && !/<\/style[\s>]/i.test(css));
  const policy = `<meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"><link rel="icon" href="data:,">`;
  const license = "<template id=\"credits\">"+safe(files.LICENSE)+"\n"+safe(files["THIRD_PARTY.md"])+"</template>";
  const products = {};
  for (const game of collection) {
    const source = "data:image/webp;base64," + files["public/covers/"+game.id+".webp"].toString("base64");
    const finish = editionCode({difficulty:"standard",accent:game.accent});
    const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">${policy}
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${safe(game.title)} · BotBento Arcade</title><style>${css}</style></head>
<body>${license}<img hidden id="cover" src="${source}" alt="">
<main id="app"></main><dialog id="sheet" aria-labelledby="sheet-title"></dialog>
<div id="toast" role="status" aria-live="polite" hidden></div>
<script data-race="${game.id}" data-finish="${finish}">${js}</script></body></html>`;
    products[game.id] = Buffer.from(page);
  }
  const lantern = documentFor(opening, await readFile(".studio-dist/lantern.js","utf8"));
  products.lantern = Buffer.from(lantern.replace('<meta charset="utf-8">', s => s+policy).replace("<body>", s => s+license));
  for(const [id,file] of Object.entries(products)) {
    assert(file.length < 2500000, id + " exceeds the single-file size budget");
    assert.equal(file.toString().match(/<\/script>/gi)?.length, 1);
  }
  return products;
}
