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
      input: { index: "index.html", library: "library.html", reports: "reports.html" },
      output: {
        codeSplitting: {
          groups: [
            { name: "mosslight-rig", test: /mosslight[\\/]rig-data\.js$/ },
            { name: "three-core", test: /three[\\/]build[\\/]three\.core/ },
            { name: "three-renderer", test: /three[\\/]build[\\/]three\.module/ },
            // Lazy pages also import the catalog, UI and preload helper. Keeping those
            // dependencies outside the entry avoids an import back to the page router.
            { name: "arcade-shared", test: /src[\\/](?:catalog|invite|ui)\.js$|vite[\\/]preload-helper\.js$/ },
            // The game and its lazy multiplayer screens use the same controls and
            // protocol. Keep them independent of the module that opens those screens.
            { name: "blockzero-shared", includeDependenciesRecursively: false,
              test: /blockzero[\\/](?:input|ui-style|privacy|loadouts|netcode|netlink|awards|map-blueprint)\.js$|worker[\\/]fps-protocol\.js$/ },
            // Leave shared loaders and rules out of the scenery and sound chunks.
            { name: "blockzero-world", includeDependenciesRecursively: false,
              test: /blockzero[\\/](?:world|harbor-ship|dressing|rigid-batches|skyline|flags|vehicle-mesh|assets|arms|arm-motion|ordnance|finishes|hands|icons|civilians)\.js$/ },
            { name: "blockzero-audio", includeDependenciesRecursively: false,
              test: /blockzero[\\/](?:audio|sfx-bank|sfx-space|announcer)\.js$/ },
          ],
        },
      },
    },
    chunkSizeWarningLimit: 550,
    target: "es2022",
  },
});
