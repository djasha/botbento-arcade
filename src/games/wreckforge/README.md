# Wreckforge

Drive a tracked siege rig through a dusk quarry and bring down 28 landmarks in five zones. The rig never stops rolling, so a run always ends.

## Files

- `level.js`: the course as plain data. Zones, structures and the roughly 3,400 members they are built from. `LEVEL` is the place to add or move a building.
- `sim.js`: the demolition itself at a fixed 60 Hz. Every member lists what holds it up. Breaking a column fails what it carried, a storey that loses its balance leans and falls as one block, blocks break on landing, and rubble builds up in a height field the rig has to climb. It uses only `+ - * /` and `Math.sqrt`, so browsers, the Worker and replays agree on every bit. Keep rendering, clocks and `Math.random` out of it. `botPolicy(state, skill)` drives the rival, Bot Arena and practice bots.
- `rig-mesh.js`, `geo.js`: the siege rig and the small bevelled-parts kit used to model it. `createAsset(accent)` works in Node without textures.
- `modules.js`: building parts (bays, columns, slabs, girders, silo rings, tanks) and their broken versions, drawn as instances.
- `world.js`: sky, layered cliffs, wet road with live reflections, rubble mounds, floodlights, site pennants and yard props.
- `fx.js`: dust, fire, sparks and loose chunks. Cosmetic only.
- `post.js`: HDR composer with bloom, blast ripple, ram blur and grade, registered with `setDraw`.
- `assets.js`: loads `public/wreckforge/`. Node and the single-file offline edition use generated textures instead.

The look follows the gritty palette in `docs/AAA-12-PILLAR-VISUAL-STANDARD.md` through `src/pbr-craft.js`. On high quality the puddles mirror the real scene. That mirror draws every second frame and is the most expensive effect, about 1 ms on an RTX 5050 laptop. Low quality paints the dusk sky in them instead. New flat ground at road height belongs in the `flat` list that `createWorld` returns, so the mirror skips it.

Changing `level.js` or `sim.js` changes scores, so existing replays stop verifying.

## Commands

- `node --test src/games/wreckforge/wreckforge.test.mjs`
- `npx vite --port 5292`, then `node scripts/wreckforge-chrome.mjs` with any of `--covers`, `--shots`, `--smoke`, `--room`, `--offline`, `--fps`. Set `PLAYWRIGHT_PATH` if Playwright is installed elsewhere, and `QA_SHOT_DIR` for screenshots. `--room` also needs Vite started with `VITE_ARCADE_SERVICE=https://arcade.botbento.com`; the script answers that host itself.

Asset sources are listed in `THIRD_PARTY.md`. All are CC0.
