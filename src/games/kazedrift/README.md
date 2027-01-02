# Kaze Drift

[Play online](https://arcade.botbento.com/kazedrift.html) · [Download for offline play](https://arcade.botbento.com/offline/kazedrift.html)

Skate a rain-washed coast road from the tunnel to the harbour. Carve with the left stick or the arrow keys, tuck for speed and hold a powerslide through the bends. Let go when the dial turns gold and the Tailwind carries you out. Ollie the cones, hit the wooden ramps and thread past the kei vans coming up the hill.

- **Aozora Coast** runs 1.85 km under summer clouds.
- **Yugure Pass** drops through autumn trees with the sun low over the water.
- **Shiozaki Night** follows the lanterns into town.

Tricks link for four seconds and the combo climbs to ×5. A fully charged slide is worth 360 points, a row of cones 240, a close call 250 and a full spin 300. A van, a cone or the rail ends the combo. Finishing first and fast adds a bonus.

## Dress the skaters

Choose **Customize** on the start card or in Pause. Every skater has four hair styles, eight hair colors, six hoodies, five decks and six sets of wheels. Drag to turn the model. Outfits are saved on the device and shown to the people you race.

## Bring a friend

Choose **Split-screen** for two people on one device. On a shared keyboard, P1 skates with WASD, ollies with F and slides with G. P2 uses the arrow keys with N and M. Two standard gamepads also work: RT tucks, LT brakes, A ollies and B slides.

Choose **Race online** and share the room code. In **Versus**, reach the harbour first. In **Co-Op**, both scores count, and sliding side by side earns a Tandem bonus.

## How it is made

Everything is built in code. There are no image, model or audio files.

- `sim.js` holds the whole race at 60 ticks per second: carving, tuck, slides, the Tailwind, jumps, traffic, cones, the rival and scoring. It never reads the picture or a clock, so the same code runs locally, in rooms and when a run is checked. `course.js` lays out the three roads, the vans, the cones and the ramps.
- `look.js` is the wardrobe. Rooms and replays carry one byte of controls per tick, and the skaters stand still during the countdown, so each seat spells its outfit there. Everyone reads the same look from the same ticks.
- `road.js` draws the wet road. The scene is drawn a second time at half resolution from under the road, and each puddle looks up into it, bent by wind and by rings from the wheels. `world.js` leaves out whatever a pass cannot show.
- `toon.js` is the one shading model for cloth, paint and leaves. `skater.js` sculpts and poses the riders, `props.js` the vans and the town, `flora.js` the trees and grass, `land.js` the coast, and `sky.js` paints the clouds and the open sea once per course. `moods.js` holds the colors and light of each course.
- `index.js` ties the picture to the race. `effects.js` adds spray, sparks, petals and wind, `hud.js` the readouts, `studio.js` the wardrobe and `audio.js` the music, wheels and water.

A frame stays under 65 draw calls with the reflection included. Nothing is allocated per frame in the race or the render loop. On a computer without a graphics chip the game lowers its resolution and keeps the mirror.

## Edit and test

From the repository root run `npm ci`, then `npm run dev` and open `/?game=kazedrift`. Run `node --test test/kazedrift-game.test.mjs` for the race, wardrobe, room and model tests. With Chrome and Playwright installed it also plays the game at desktop and phone size. `npm run build` generates the standalone HTML and checks its size, the source archives and the model file.
