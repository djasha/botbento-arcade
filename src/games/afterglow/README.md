# Afterglow

Pip carries the last post over the fictitious canal city of Bellora. The 662 m route has 15 roofs, 94 letters and 27 obstacles. One run takes about 65 seconds at normal speed.

## Play

Steer with A/D or left/right. Tap once per lane or hold to cross both. The courier runs automatically. Press Space at the paired gold chevrons to clear a gap. Jump or sidestep red chimneys. Press Shift to slide under striped awnings. Use W/S or up/down to change pace. On a phone, use the directional controls and **Jump** or **Slide**.

Collecting letters in succession raises their value from 50 to 250 points. A missed letter resets the multiplier. Each clean obstacle is worth 100 points, and each metre adds five. Reaching the station earns up to 1,200 points for remaining chances, plus 20 points per second under 85 seconds.

## Customize with a bot

Try asking for “an indigo scarf and a new clock face, with the same hitboxes and timing.” Keep the route seed and difficulty fixed when comparing runs.

- `meta.js` holds the default scarf color, game details and controls.
- `course.js` owns the deterministic fixed-step movement, course lengths, difficulty and scoring. Update the route copy when editing it.
- `courier.js` models Pip in local coordinates with named joints and a procedural double-tail scarf. Call `createAsset("#6552db")` from `index.js` to reuse Pip independently. A GLB export keeps the pose, colored meshes and pivots. Running, jumping, landing and wind movement are driven by the source.
- `city.js` and `track.js` build the façades, canal bridges, rooftops and obstacles. `geometry.js` batches the rigid parts.
- `atmosphere.js` renders the sky and water. `effects.js` handles the mail, gulls, pickup bursts and contact shadows.
- `index.js` connects the scene to the shared arcade shell. It owns the chase camera and resource cleanup.

## Run and verify

From the Arcade root, install with `npm ci`, then run `npm run dev` and open **Afterglow**. This project uses ES modules, Three.js r187, WebGL 2 and the shared Vite build. Geometry and textures are generated locally. No external asset host or additional model files are required.

Run `node --test src/games/afterglow/afterglow.test.mjs` to check scoring, retries, controls, all nine difficulty and speed combinations, scene cleanup and a glTF 2.0 binary export. These Node checks do not measure browser frame rate or real-device behavior.

## Light and surfaces

Rain collects between the raised copper seams. High quality reflects the city every other frame and adds moving caustics. Performance mode shades the pools with a painted sunset. Both modes keep boot contacts, moving pennants and lit windows.
