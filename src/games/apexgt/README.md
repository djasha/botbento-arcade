# Apex GT

One rolling-start lap of the Porto Vela harbour circuit, 5.4 km long, against seven GT3 rivals at twilight in light rain. Built for BotBento Arcade's fixed 60 Hz replay, Bot Arena and online room contracts.

## Files

- `track.js` holds the circuit as arrays sampled every 2 m: position, tangent and curvature. `sample(list, d)` interpolates and wraps. Lateral `x` is positive to the driver's right.
- `sim.js` is the whole game: `createRace` (handling, ERS, slipstream, drift, apex zones, rivals, scoring), `corners`, `pace`, `line` and the `botPolicy` driver. It has no rendering, clock or randomness. Verified leaderboards and rooms replay it, so any change to its numbers invalidates saved replays.
- `car-mesh.js` sculpts the original hypercar from a signed distance field, meshes it, then cuts panels into material classes. `carGeometry(true)` is about 120k triangles for the player and the exported GLB. `carGeometry(false)` is about 42k for rivals. It runs in Node.
- `assets.js` loads `public/apexgt/` once per page. In Node and the single-file offline edition it resolves to `null`, and `standIns()` supplies small procedural textures.
- `look.js` has the materials: wet asphalt with a planar mirror, triplanar cliffs, facades, sea, sky, haze and crowd. `detailCar` adds flake, carbon weave, rain beads and tunnel light bars to the cars.
- `world.js` places everything along the track: barriers, fences, lamps, tunnel, suspension bridge, terrain, city, marina, stands, gantries, scanned props and planting.
- `effects.js` pools spray, tyre smoke, sparks, skid marks, exhaust flames, slipstream ribbons, lamp flares and drizzle.
- `post.js` renders the road mirror, then `RenderPass`, `UnrealBloomPass`, the grade and `OutputPass` through a 4x MSAA half-float target. Low quality keeps the MSAA target and `OutputPass` only.
- `index.js` binds the race to the scene, moves the cameras and stages the launch shot (`HERO`).

## Tuning notes

- Difficulty lives in `levels` at the top of `sim.js`.
- Exposure is set in `index.js`, bloom and grade in `post.js`, and haze and sky in `look.js`.
- `SKY_TURN` in `assets.js` rotates the sunset. Keep `SUN` in `look.js` pointing the same way.
- Every material passes through `look.dress`, which adds haze. New lit materials need it too.
- `material.envMapIntensity` only works when `material.envMap` is set, so `index.js` assigns the baked sky to each one.

## Commands

- `node --test src/games/apexgt/apexgt.test.mjs`
- Start `npx vite --port 5293`, then run `node scripts/apexgt-chrome.mjs` with `--covers`, `--shots <folder>`, `--fps` or `--room`. The room check also needs Vite started with `VITE_ARCADE_SERVICE=https://arcade.botbento.com`; it bridges the socket to the local Worker class and blocks every other outside request. With no flag it checks desktop keys and touch play. Set `PLAYWRIGHT_PATH` if Playwright is installed elsewhere.

## Assets

All textures, scans and the sky are CC0 files from Poly Haven, resized and bundled in `public/apexgt/`. The full list is in `THIRD_PARTY.md`. Nothing loads from another site.
