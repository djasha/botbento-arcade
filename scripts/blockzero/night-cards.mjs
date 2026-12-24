// Cropped lobby cards from shipping playfield captures. The centre band
// survives object-fit: cover on a compact, landscape lobby.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { mapSize } from "../../src/games/blockzero/maps/catalog.js";

const cli=realpathSync(execFileSync("which",["gltf-transform"],{encoding:"utf8"}).trim());
const sharp=createRequire(cli)("sharp");
for (const [id,view] of [["neonquay","street"],["chromehelix","atrium"]]) {
  const label=mapSize(id), width=232;
  const badge=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="47">
    <path fill="#041118" fill-opacity=".85" d="M0 0H${width}V37l-10 10H0Z"/>
    <path fill="#60ebdc" d="M0 0h5v47H0Z"/>
    <text x="19" y="32" fill="white" font-family="DejaVu Sans" font-weight="bold" font-size="24">${label}</text>
  </svg>`);
  await sharp("docs/performance/blockzero-maps7-8/"+id+"-"+view+".webp")
    .resize(864,486).extract({width:864,height:268,left:0,top:id==="neonquay" ? 109 : 85})
    .composite([{input:badge,left:20,top:id==="neonquay" ? 204 : 18}]).webp({quality:88})
    .toFile("public/blockzero/maps/"+id+"/preview.webp");
}
