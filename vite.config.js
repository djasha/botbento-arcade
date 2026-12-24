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
            // Block Zero opens as one page but ships in parts: its scenery, its sound and
            // the rest. Take only these files. Loaders and rules they share with other
            // pages stay where they are, or the home page would have to fetch them.
            { name: "blockzero-world", includeDependenciesRecursively: false,
              test: /blockzero[\\/](?:world|dressing|skyline|flags|vehicle-mesh|assets|arms|arm-motion|ordnance|map-blueprint)\.js$/ },
            // Operators read finishes when the module loads. Keep the two data
            // modules upstream of both the arena shell and the weapon renderer.
            { name: "blockzero-rules", includeDependenciesRecursively: false,
              test: /blockzero[\\/](?:weapons|awards)\.js$/ },
            { name: "blockzero-arsenal", includeDependenciesRecursively: false,
              test: /blockzero[\\/](?:gunmodel|finishes|viewmodel|hands|operators|icons)\.js$/ },
            { name: "blockzero-audio", includeDependenciesRecursively: false,
              test: /blockzero[\\/](?:audio|sfx-bank|sfx-space)\.js$/ },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 550,
    target: "es2022",
  },
});
