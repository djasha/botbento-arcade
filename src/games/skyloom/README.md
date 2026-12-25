# Skyloom

Fly the Glasswing through 32 golden arches over four floating gardens. The ray flies forward and adjusts its own altitude. Use A and D or the arrow buttons to steer. Hold Focus (Space) for help on a sharp turn or Rush (Shift) to trade reaction time for points.

An arch earns 100 points. A bullseye adds 50 and full Rush adds 30. Each previous arch in the current streak adds 10 more, up to 60. Missing one breaks the streak. Any successful pass restores some Focus. The best possible score is 7,470.

## Remix

- Change the title, accent and control labels in [meta.js](./meta.js). Pass `options.accent` and `options.difficulty` to override the paint and select `relaxed`, `standard` or `expert`.
- Edit the four sets of eight turns, speed, arch radius and score rules in [flight.js](./flight.js). The same seed repeats the course. Motion uses a fixed 60 Hz step.
- Change the light and camera in [index.js](./index.js), the atmospheric shaders in [sky.js](./sky.js), the terraces in [gardens.js](./gardens.js) or the guide and wake in [route.js](./route.js).
- Reuse the standalone ray from [ray.js](./ray.js) with `import { createAsset } from "./ray.js"`. Call `createAsset("#19dee4")` to get a fresh Three.js group. Keep [mesh.js](./mesh.js) and [meta.js](./meta.js) with it. Its editable groups include Port wing, Starboard wing, Coral pennant and Starlight tails. The GLB exports the rest pose. Animation lives in [index.js](./index.js).

## Run and check

The project uses JavaScript ES modules, Three.js r187 and WebGL 2. Install the arcade dependencies from the root lockfile and run `npm run dev`. The shared shell handles audio, controls, pausing and saved scores. No network asset fetches are required.

Run `node --test src/games/skyloom/skyloom.test.mjs` from the arcade root. The tests exercise flight, scores, replay, portrait and landscape camera geometry, cleanup and GLB export. Browser and device performance need a live renderer.

## Light and surfaces

The launch deck catches the Glasswing’s shadow. Above it, the canvas, brushed keel and brass arches catch the peach light differently. The cloud sea scatters light through its thin edges. It has no water surface to mirror or cast caustics.
