# Ironroad

A wasteland race along a broken freight overpass, built on the Arcade's fixed 60 Hz replay, Bot Arena and room contracts. Six cars, 4.8 km, three collapsed spans.

## Files

- `sim.js`: the whole race. Handling, drift, nitro, slipstream, ramps, barricades, five rivals, clock, score, `inspect()` and the `pilot` driver. It uses only `+ - * /`, `sqrt`, `floor`, `min`, `max` and `abs`, so browsers, Node and the Worker agree on every bit. Keep it free of rendering, clocks, randomness and trigonometry.
- `route.js`: turns race distance into a 3D road with bends, climbs and banking. Drawing only.
- `vehicle-mesh.js`, `kit.js`: the interceptor, sculpted in code from about 110k triangles. `createAsset(accent)` exports it without textures.
- `overpass.js`: deck, barriers, trusses, gantries, piers, broken spans, ramps, boosters and barricades that fly when hit.
- `freight.js`: the rail viaduct, freight train, power lines and refinery.
- `canyon.js`: cliffs, mesas, sky, and the reflection environment baked at load.
- `wash.js`: the shallow river on the canyon floor, with caustics and a sky reflection.
- `flags.js`: torn red war flags along the deck and pennants on every car. They glow when the sun is behind them.
- `air.js`: sun direction, shared height haze with drifting dust banks, and the dust and grime layered on every material.
- `fx.js`: nitro flames, dust, smoke, sparks, tyre marks and stack plumes.
- `post.js`: HDR composer with god rays, bloom, speed blur, colour grade and output pass, registered with `setDraw`.
- `assets.js`: loads the local art in `public/ironroad/`. Node and offline HTML copies get generated surfaces instead.
- `index.js`: joins the race to the scene, cameras and effects.
- `meta.js`: gallery text, controls and scoring.

## Change it

- Course: edit `bends`, `climbs`, `JUMPS`, `STRIPS` and `BLOCKS` in `sim.js`. The scenery follows. Any edit here changes scores, so saved replays and leaderboards for this game stop matching.
- Light: `SUN` in `air.js`. The sky, haze, shafts and reflections all follow it.
- Paint: pass `accent`. Rival liveries are listed at the top of `index.js`.

## Check it

- `node --test src/games/ironroad/ironroad.test.mjs`
- Start `npx vite --host 127.0.0.1 --port 5291`, then run `node scripts/ironroad-chrome.mjs` for desktop, touch and frame-rate checks, `--room` for a two-player room with a viewer, or `--covers` to regenerate both covers. Use a real GPU.

## Look

The game follows the gritty palette in `docs/AAA-12-PILLAR-VISUAL-STANDARD.md` and uses all twelve pillars through `src/pbr-craft.js`. The tables `relief` and `lamps` at the top of `index.js` set how rough each paint, chrome and rust surface is and how hot each lamp burns. The river reflects a painted sky and not the live scene, because only sky and cliffs would show in it. Low quality drops the rim light on the cliffs and half the flags.

Art is CC0 from Poly Haven. Sources are listed in `THIRD_PARTY.md`.
