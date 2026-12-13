# Coastline

An original 3.2 km coastal time trial. The car cruises by itself. Use A/D or the arrow keys to steer and release to settle into a lane. Hold W or ↑ to accelerate, Space for boost and Shift or ↓ to brake. On touch, steer and hold Boost or Brake.

Pass cleanly to earn time and refill the boost meter. A streak raises the points per pass. Contact breaks the streak and costs time. After a rear bump, steer around the slower car.

## Remix

- Edit `meta.js` for the title, instructions and default paint. The shell can override paint through `options.accent` and select relaxed, standard or expert through `options.difficulty`.
- Adjust the clock, handling, points and traffic in `race.js`. Replay the same seed at a fixed 60 Hz to reproduce a run. The opening three cars always leave room to learn.
- Reshape the Mistral GT with the body stations and canopy in `model.js`. Import `createAsset("#17bad2")` from `index.js` for an independent Three.js group. It faces local −Z, uses metres, and exports through GLTFExporter without external textures.
- Edit `route.js` for road curvature. The terrain, vehicles and camera share its banked coordinates. Keep the width aligned with the lane markings in `weather.js` and lane centres in `race.js`.
- Edit `coast.js` for landmarks and planting, `cliff.js` for rock surfaces, `landscape.js` for the distant mountains and `weather.js` for water, reflections and light. All geometry, textures and shaders are generated locally.
- `index.js` connects the race to the Arcade shell, which owns input, sound, score storage, rendering and cleanup.

## Check a change

Use the Arcade project's Node.js 22.14+ environment, Three.js r187 and Vite. From the project root run `node --test src/games/coastline/coastline.test.mjs`. The suite covers lane changes, brake and boost priority, contact, scoring, timeout, replay, all three difficulty modes, composition and binary glTF export.

For a quick driving check, hold boost from the start. At 1.65 seconds steer right for about 0.38 seconds, then release. On the standard course with seed 9, the car passes three rivals by the three-second mark. Watch the next gap and steer back to centre.
