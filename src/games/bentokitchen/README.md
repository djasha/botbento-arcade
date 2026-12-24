# Bento Kitchen Rush

Two chefs run a two-minute shift. Walk to a counter, take an ingredient with Action and follow the steps on ticket A or B. Hold Alt at the marked counter to prep. Add each finished ingredient to the matching tray, collect the completed dish with Action and take it to Serve.

- **Reach.** The lit counter is the one Action and Alt will use. Selection favors the counter you face and the one your food belongs on.
- **Prep.** Holding Alt at the right counter plants the chef there. Pushing away leaves, and the progress is kept until the food leaves your hands.
- **Bins.** Tapping the same supply again returns an ingredient. A different supply swaps it. Finished food that a ticket still needs takes two taps to discard.
- **Toss and dash.** Tap Alt while holding food to throw it the way you face, to a teammate, free counter or matching tray. Tap it on the move with empty hands to dash.
- **Train.** The bridge moves. Cross it empty-handed, and use a teammate or the yellow belt carrier to move food across. A throw toward the far side finds a free teammate first, then the belt.

| Kitchen | First orders | Star thresholds on Standard |
| --- | --- | --- |
| Harbor Bento Stall | Onigiri and salmon sashimi | 200 / 1,000 / 3,200 |
| Bamboo Express Train | Ramen and tempura | 300 / 1,250 / 2,900 |
| Sakura Night Market | Golden bento and ramen | 500 / 1,800 / 4,200 |

| Difficulty | Ticket time | Chain window | Time tip | Payout | Star thresholds |
| --- | --- | --- | --- | --- | --- |
| Relaxed | 1.4× | 1.25× | up to 40 | 0.8× | 0.85× |
| Standard | 1× | 1× | up to 40 | 1× | 1× |
| Expert | 0.64× | 0.75× | up to 80 | 1.25× | 1.25× |

Every third chained order starts double-scoring fever. A missed ticket breaks the chain. Each stage keeps its best star count for this page session. The highest rating equips an apron trim, petal toque or golden toque on the next shift. The shell can launch any kitchen.

## Integration

- Register the slug `bentokitchen` and the metadata from `meta.js` in the shared integration wave. Include the public art directory in the site's asset manifest and cache version. Shared routes, controls, networking, cover art and release packaging are owned by the host project.
- Await `prepare()` before `createGame()` for the Blender rig and maps. Browser assets use the Arcade art worker and local URLs. The independent model exporter, Node tests and portable player also have synchronous geometry.
- Call `update(1/60, p1, p2)` in seat order. An absent second input runs the assistant. An explicit null first input supports takeover after disconnect. Neutral human input is an empty object. The HUD follows the renderer canvas and is removed on dispose.
- Edit station coordinates, menus, star thresholds, timers and the difficulty table in `sim.js`. It also exposes `createSimulation({ seed, stageId, difficulty })`, `step(p1, p2)`, `inspect()`, `reset()` and `botPolicy(slot)`. No render timing or cosmetic progression enters simulation.
- Change props and lighting in `world.js`, joint poses in `chefs.js`, tickets in `hud.js` and food symbols in `icons.js`. `options.accent` tints the apron and toque trim of this device's own chef.
- Both top-level and options-based rumble callbacks are supported.

## Sound

All audio is synthesized. `synth.js` renders the instruments and effects once, `music.js` holds one 16-bar tune per kitchen and its sequencer, and `audio.js` owns the mix and the context.

- No `AudioContext` exists until a shift is drawn in `play` mode with `options.audible()` on. A context the browser holds back resumes on the next touch or key.
- The shell stops drawing a paused game without telling it. A 60 ms timer watches the stage mode, the mute switch, tab visibility and the time since the last frame. It fades the mix out, then suspends the context. The tune continues from the same beat.
- `reset()` rewinds the tune. `dispose()` fades, closes the context and removes its listeners.
- Events wait for the next drawn frame. Restoring a save replays ticks without drawing, so that stays silent.
- Fever plays the tune 13% faster with a bell line on top. The last 20 seconds run 5% faster.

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
