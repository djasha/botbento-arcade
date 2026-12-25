# Mosslight: Two Lanterns

A co-op story in three chapters. **Pip** carries the last ember of the sun and **Lumi** the last drop of the tide. Together they relight a sleeping valley and wake its stone guardian. The bots need about a minute per chapter. A solo run closes after four minutes and an online run after five, to fit the arcade's replay and room limits.

## Play

| Action | Solo or online | Local P1 | Local P2 | Gamepad |
| --- | --- | --- | --- | --- |
| Walk | WASD or arrows | WASD | Arrows | Left stick or D-pad |
| Hop, flutter in the air, hold to glide | Space or J | Space or F | N | A |
| Glow | Shift or K | Left Shift or G | Right Shift or M | B |

Touch uses the direction buttons, Hop and Glow. Press Hop and Glow together in solo play to swap sprites.

Only Pip's glow warms sun crystals, braziers and the sun lamp. Only Lumi's glow grows vines, raises lilies, turns wheels and mirrors. When both glow within reach of each other, a **Harmony Link** opens seals and wakes relay crystals. Falling costs a moment, never the run.

1. **Whispering Grove**: twin plates lower the drawbridge, Lumi holds a vine bridge for Pip, Pip charges the sun-lift, and the moon door wants a Harmony Link.
2. **Clockwork Aqueduct**: two wheels turned together, a seesaw that throws a friend to the terrace, four mirrors, two beams, one flooded sluice.
3. **Sky Sanctuary**: ribbons through crystals draw bridges of light, and the Guardian wakes in three steps: warm its hands, catch its three dreams, sing the last line.

## Modes

- **Same screen** (`local2p`): one camera. When the sprites part by more than 13.6 m it opens into two, with a soft glowing seam, and it closes again under 11.2 m. The seam lies flat on a tall screen. The run carries on through all later chapters.
- **Two devices** (`online2p`): a full camera on the sprite in `localSlot`, with a pointer to a friend out of view.
- **Solo**: the companion plays the other sprite. It also takes over a sprite whose input is `null`.

## Files

- `sim.js` holds every rule at a fixed 60 ticks per second, using only `+ − × ÷ √`, so two devices never drift. `digest()` sums up its state.
- `chapters.js` is the level data: ground, devices, lanterns, story and hints. `companion.js` plans routes for the companion and for `botPolicy`.
- `motion.js` samples the previous and current ticks at display time. The interpolated pose never feeds back into simulation.
- `foliage.js` grows crowns, bushes, ivy and grass, and bakes a chapter's plants into one draw. Crowns more than 19 m away switch to a lighter shape.
- `batches.js` folds all stone into one multi-draw, all lamps into another, running water into one mesh, and both sprites with their cloth into one skinned mesh. Each multi-draw picks its pieces for each eye and for the sun.
- `world.js`, `masonry.js`, `movers.js` and `effects.js` build the scene; `shaders.js` holds its materials; `view.js` owns cameras, split, bloom and grade.
- `actors.js` animates the sprites. `sprites.js` holds their rig, and `createAsset(accent)`, which needs no DOM or renderer. `rig-data.js` is baked by Blender.
- `hud.js` and `audio.js` hold the words and the synthesized sound. Both do nothing without a browser. The words touch the page only when something changes.
- `assets.js` loads `public/mosslight/` and keeps simple stand-ins, so the game still runs when those files are missing.

## Rebuild the art

`scripts/mosslight/build.sh` downloads the CC0 sources and rebuilds everything in `public/mosslight/`. It needs Node 22, Blender 5, ffmpeg, cwebp and gltf-transform. The script installs pinned mesh simplification tools in its cache folder. Sources and authors are in [CREDITS.md](CREDITS.md).

## Verify

```sh
node --test src/games/mosslight/mosslight.test.mjs
node scripts/mosslight/mosslight-chrome.mjs <output folder>
node scripts/mosslight/pace-chrome.mjs [row name]
```

The other two commands need Playwright. The second checks inputs, all chapters, split and merged views, both online slots and missing art. It saves screenshots and fails on unexpected console errors, WebGL errors, page writes in a steady view or a missed rendering budget. On browsers with `WEBGL_multi_draw`, the targets are under 30 calls and 200,000 triangles for a single view, and under 45 calls and 350,000 triangles for two views. Three.js counts a multi-draw as one call and falls back to individual draws on browsers without that extension.

SwiftShader is the default. On Linux with Vulkan, use `MOSS_GPU=1 FRAMES=30` to time the detected GPU. Timings include the browser round trip to a GPU fence after each draw and exclude screenshot capture and vsync. They measure serialized frame latency. Add `BATCH=60` to measure mean throughput with a single GPU fence after 60 more frames. To sample bot routes every ten ticks through the three chapter endings, run the same command with `SHOTS=ready SWEEP=10`.

The third command times live, adaptive frames in a 1280 × 674 canvas on the GPU, for every chapter in one view and in split view. It prints the smallest buffer, draw calls, and GPU, frame and script times. A GPU that lowers its clock under light load can swing these numbers two or three times over, so compare versions in turns.

## Add it to the arcade

This folder does not register itself. The shared files still need: a catalog entry in `src/catalog.js`; `mosslight` among the games whose art `worker/site.js` serves; the game's id and covers in `scripts/pack.mjs`; and a line in `THIRD_PARTY.md` pointing to the credits.
