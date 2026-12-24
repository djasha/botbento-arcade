# Mosslight: Two Lanterns

A co-op story in three chapters. **Pip** carries the last ember of the sun and **Lumi** the last drop of the tide. Together they relight a sleeping valley and wake its stone guardian. The bots need about a minute per chapter. A solo run closes after four minutes and an online run after five, to fit the arcade's replay and room limits.

## Play

| | Keyboard | Gamepad |
| --- | --- | --- |
| Walk | WASD or arrows (2P: P1 WASD, P2 arrows) | Left stick |
| Hop, flutter in the air, hold to glide | Space, F or N | A |
| Glow (hold) | Shift, G or M | B |
| Swap sprite, solo only | Hop and Glow together | A and B together |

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
- `world.js`, `masonry.js`, `movers.js` and `effects.js` build the scene; `shaders.js` holds its materials; `view.js` owns cameras, split, bloom and grade.
- `actors.js` animates the sprites. `sprites.js` holds their rig, and `createAsset(accent)`, which needs no DOM or renderer. `rig-data.js` is baked by Blender.
- `hud.js` and `audio.js` hold the words and the synthesized sound. Both do nothing without a browser.
- `assets.js` loads `public/mosslight/` and keeps simple stand-ins, so the game still runs when those files are missing.

## Rebuild the art

`scripts/mosslight/build.sh` downloads the CC0 sources and rebuilds everything in `public/mosslight/`. It needs Node 22, Blender 5, ffmpeg, cwebp and gltf-transform. Sources and authors are in [CREDITS.md](CREDITS.md).

## Verify

```sh
node --test src/games/mosslight/mosslight.test.mjs
node scripts/mosslight/mosslight-chrome.mjs <output folder>
```

The second command needs Playwright. It checks all three chapters, the split and both online views for console errors and saves a picture of each. It draws in software, so it does not measure frame rate on a real graphics card.

## Add it to the arcade

This folder does not register itself. The shared files still need: a catalog entry in `src/catalog.js`; `mosslight` among the games whose art `worker/site.js` serves; the game's id and covers in `scripts/pack.mjs`; and a line in `THIRD_PARTY.md` pointing to the credits.
