# Bento Kitchen Rush

Two chefs run a two-minute shift. Walk to a labeled counter, take an ingredient with Action and follow the steps on ticket A or B. Hold Alt while stationary to prep. Add each finished ingredient to the matching tray, collect the completed dish with Action and take it to Serve. Tapping the same supply again returns an ingredient. A different supply swaps it.

Move and tap Alt to dash empty-handed or toss toward a teammate, free counter or matching tray. The train bridge moves. Cross it empty-handed and use the yellow belt carrier or a teammate to move food across. Action can swap a held item with the one on the belt.

| Kitchen | First orders | Star thresholds |
| --- | --- | --- |
| Harbor Bento Stall | Onigiri and salmon sashimi | 200 / 900 / 2,400 |
| Bamboo Express Train | Ramen and tempura | 300 / 1,250 / 2,900 |
| Sakura Night Market | Golden bento and ramen | 500 / 1,700 / 3,600 |

Every third chained order starts double-scoring fever. A delivery earns the base dish value plus up to 40 time points. A missed ticket breaks the chain. Each stage keeps its best star count for this page session. The highest rating equips an apron trim, petal toque or golden toque on the next shift. The shell can launch any kitchen.

## Integration

- Register the slug `bentokitchen` and the metadata from `meta.js` in the shared integration wave. Include the public art directory in the site's asset manifest and cache version. Shared routes, controls, networking, cover art and release packaging are owned by the host project.
- Await `prepare()` before `createGame()` for the Blender rig and maps. Browser assets use the Arcade art worker and local URLs. The independent model exporter, Node tests and portable player also have synchronous geometry.
- Call `update(1/60, p1, p2)` in seat order. An absent second input runs the assistant. An explicit null first input supports takeover after disconnect. Neutral human input is an empty object. The HUD follows the renderer canvas and is removed on dispose.
- Edit station coordinates, menus, star thresholds and timers in `sim.js`. It also exposes `createSimulation({ seed, stageId, difficulty })`, `step(p1, p2)`, `inspect()`, `reset()` and `botPolicy(slot)`. No render timing or cosmetic progression enters simulation.
- Change props and lighting in `world.js`, joint poses in `chefs.js`, tickets in `hud.js` and Web Audio effects in `audio.js`. Sound follows the shell's `options.audible()` switch. Both top-level and options-based rumble callbacks are supported.

## Bake and verify

Run from the repository root with the project's Node dependencies installed.

```sh
node --test src/games/bentokitchen/bentokitchen.test.mjs
node scripts/bentokitchen/bentokitchen-chrome.mjs
```

The second command needs Playwright and Chromium. It bundles in memory with Vite, intercepts all requests and writes ready and two-player captures into ignored `scripts/bentokitchen/qa.local/`. Pass one or more stage IDs or `portrait` to limit the run. Set `CHROMIUM` to select a binary, `FRAMES` to adjust the sample length, `SHELL_HUD=1` to reserve the host's top row, or `HARDWARE=1` for Vulkan instead of SwiftShader. Check the reported renderer and frame intervals separately from JavaScript submission time.

The committed assets are ready to use. To rebuild them, install Python 3 with Pillow and requests, Blender 5.3 and the glTF Transform CLI on PATH. Then run the following command.

```sh
python3 scripts/bentokitchen/bake.py
```

The baker checks the original 2K downloads against Poly Haven metadata, resizes PBR maps, brushes the steel, writes a 1024 × 512 Radiance environment, regenerates the vertex-painted joint meshes from `chef.py` and applies meshopt compression. It also rebuilds [the source credits](CREDITS.md).
