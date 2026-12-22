# Ironroad

A wasteland race along a broken freight overpass, built on the Arcade's fixed 60 Hz replay, Bot Arena and room contracts. Six cars, 4.8 km, three collapsed spans.

## Files

- `sim.js`: the whole race. Handling, drift, nitro, slipstream, ramps, barricades, five rivals, clock, score, `inspect()` and the `pilot` driver. It uses only `+ - * /`, `sqrt`, `floor`, `min`, `max` and `abs`, so browsers, Node and the Worker agree on every bit. Keep it free of rendering, clocks, randomness and trigonometry.
- `route.js`: turns race distance into a 3D road with bends, climbs and banking. Drawing only.
- `vehicle-mesh.js`, `kit.js`: the interceptor, sculpted in code from about 110k triangles. `createAsset(accent)` exports it without textures.
- `overpass.js`: deck, barriers, trusses, gantries, piers, broken spans, ramps, boosters and barricades that fly when hit.
- `freight.js`: the rail viaduct, freight train, power lines and refinery.
- `canyon.js`: cliffs, mesas, sky, and the reflection environment baked at load.
- `air.js`: sun direction, shared height haze, and the dust and grime layered on every material.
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

Art is CC0 from Poly Haven. Sources are listed in `THIRD_PARTY.md`.
