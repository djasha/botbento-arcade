import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { artGames } from "./worker/site.js";
import { defineConfig } from "vite";

const art = createHash("sha256");
for (const id of artGames) {
  const dir = "public/" + id + "/";
  for (const file of readdirSync(dir, { recursive: true }).sort()) {
    if (/\.(glb|webp|hdr|json|wav)$/.test(file)) art.update(file).update(readFileSync(dir + file));
  }
}
export default defineConfig({
  define: { __ART_VERSION__: JSON.stringify(art.digest("hex").slice(0, 16)) },
  base: "./",
  build: {
    // Three's renderer is imported once, only on opening a game or model.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "three-core", test: /three[\\/]build[\\/]three\.core/ },
            { name: "three-renderer", test: /three[\\/]build[\\/]three\.module/ },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 620,
    target: "es2022",
  },
});
