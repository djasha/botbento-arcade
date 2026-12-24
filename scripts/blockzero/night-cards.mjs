// Recreate the lobby crops from the current 1080p proofs without launching
// Chromium. The Wave 22C capture also writes both cards from the framebuffer.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";

const cli=realpathSync(execFileSync("which",["gltf-transform"],{encoding:"utf8"}).trim());
const sharp=createRequire(cli)("sharp");
for (const [id,view] of [["neonquay","alley"],["chromehelix","atrium"]]) {
  await sharp("docs/performance/blockzero-wave22c/"+id+"-"+view+".webp")
    .resize(864,486).extract({width:864,height:268,left:0,top:85}).webp({quality:87})
    .toFile("public/blockzero/maps/"+id+"/preview.webp");
}
