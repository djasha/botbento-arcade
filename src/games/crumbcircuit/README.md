# Crumb Circuit

[Play online](https://arcade.botbento.com/crumbcircuit.html) · [Download for offline play](https://arcade.botbento.com/offline/crumbcircuit.html)

Race three laps against five other pocket cars. Take the inside line, scoop up gold buttons and watch for the warning ring under Pepper's paw. Hold the throttle when the last light comes on for a quick start. Hold Drift through a bend until the sparks light up, then release for a short burst.

- **Toast Terrace** awards stars for a hoop roll, two perfect drifts and a podium finish. Tap Drift while rising off a ramp to roll through the hoop. Release a charged drift just as the sparks turn gold.
- **Sofa Speedway** rewards a power pass, a three-hit combo and a podium finish. Boost from just behind a slower rival and make contact on the ground. A rolling ball can also be knocked out of the way.
- **Moonbeam Loft** asks for three hoop rolls, a four-hit combo and first place. Chain hoops, passes and perfect drifts without a collision to build a combo up to ×5.
- **Bubble Bay** awards stars for four perfect foam drifts, launching a rubber duck and a top-three finish. Hold Drift in the foam and release as the sparks turn gold. Jump past the running tap and boost into the duck as it crosses the track.

The finish shows the actual cars, the goals each driver earned and a tip for the next attempt. Solo stars accumulate across runs on this device for each course and difficulty. Lap splits compare against your fastest whole race on that course and difficulty. Negative times mean you are ahead. The points leaderboard tracks a separate record.

## Bring a friend

Choose **Split-screen** for two people on one device. On a shared keyboard, P1 drives with WASD, boosts with F and drifts with G. P2 drives with the arrow keys, boosts with N and drifts with M. Two standard gamepads also work. Use the left stick to steer, RT to accelerate, LT to brake and the bottom and right face buttons to boost and drift.

Choose **Race online** and share the room code. The other player can enter it on the [game page](https://arcade.botbento.com/games/crumbcircuit). Each driver chooses a car. The host chooses the stage and mode, starts the race and can switch tracks for a rematch. A computer driver takes over if a player disconnects.

In **Versus**, cross the finish line before your friend. In **Co-Op**, tuck in behind your teammate to give both cars a boost and earn 75 team points per shared boost. Touch players accelerate automatically after the lights. On a solo keyboard use WASD or the arrows, Space to boost and Shift to drift.

## Edit and test

The simulation advances at 60 ticks per second. Course samples, pickup positions, paw timing, driver input, contact and scoring are independent of frame rate. The same simulation runs locally, in Arcade's two-player rooms and during replay verification.

- Edit the course layouts in `circuit.js`, vehicle handling in `handling.js` and race rules in `sim.js`.
- The cars, kitten, rooms and textures are generated in code. The `toys` modules build the moving models. `room.js`, `props.js`, `surfaces.js` and `road.js` build the world. `motor.js` synthesizes the engine and tire sounds.
- `fur.js` turns the kitten's skins into a layered coat and `eyes.js` sets her irises behind glass. `botany.js` grows the leaves, and `toybox.js` adds scratches and dust to the cars.
- `power.js` picks the picture: 0 is Low, 1 is High and 2 is Ultra. In the desktop app, Auto starts at Ultra on a real graphics card and steps down when frames run late. In a browser Ultra is a choice under Graphics.
- `race-dials.js` paints the speedometer, map, badges and callouts with the alphabet in `lettering.js`. `player-styles.js` dresses the page controls to match.
- `index.js` draws a chase view for each player, with readouts and a route map from `instruments.js`. The two views share a finish photo built by `podium.js`. `paddock.js` presents the result, `challenges.js` defines the goals and `records.js` saves solo progress.

After building, run `node scripts/crumbcircuit-perf.mjs` with Chrome and Playwright installed. It drives the opening stretch of all four tracks and reports frame intervals, resolution and progress. Add `--resume` to save and reopen the same course. Add `--finish` to drive all three laps of each course and check the finish photo as well. The check fails if a program links or Three first queries its shader log after the start. The latter can block on GPU work even for a linked program. Compare timings on the same device at the same resolution.

From the repository root run `npm ci`, then `npm run dev` and open `/?game=crumbcircuit`. Run `node --test src/games/crumbcircuit/*.test.mjs` for the focused handling, geometry, racing and synchronization tests. `npm run build` generates the standalone HTML and checks its size, the source archives and model files.
