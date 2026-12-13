// Build the opt-in leaderboard and live race service separately from the static site.
import { build } from "vite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
await build({
  root, configFile:false, publicDir:false,
  build:{
    outDir:".worker-dist",emptyOutDir:true,copyPublicDir:false,reportCompressedSize:false,target:"es2022",minify:true,
    lib:{entry:resolve(root,"worker/arcade.js"),formats:["es"],fileName:()=>"arcade.mjs"},
    rolldownOptions:{external:["cloudflare:workers"]},
  },
});
