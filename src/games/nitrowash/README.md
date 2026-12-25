# Nitro Wash

A desert sprint for six war-cars: open flats, a flood-wash two feet deep, then a red-rock canyon with a dust storm behind. 4.5 km on the Arcade's fixed 60 Hz replay, Bot Arena and room contracts. All geometry, textures and light are made in code, so the offline copy looks the same as the online one.

## Files

- `sim.js`: the whole race. Handling, drift, two-stage nitro, slipstream, dunes, shallows, barricades, five rivals, the storm, score, `inspect()` and the `pilot` driver. It uses only `+ - * /`, `sqrt`, `floor`, `min`, `max`, `abs` and `sign`, so browsers, Node and the Worker agree on every bit. Keep it free of rendering, clocks, randomness and trigonometry.
- `route.js`: turns race distance into 3D ground: bends, dunes, wash beds and cliff feet. Drawing only. Still water is always at height 0.
- `model.js`, `kit.js`: the Rustfang, sculpted from about 97k triangles. `createAsset(accent)` exports it without textures. Rivals share its body with three other roof loads.
- `surfaces.js`: data textures for sand, mud, pebbles and bedded sandstone. They need no canvas, so they also run in Node.
- `air.js`: sun direction, dust haze, storm light, water light on the bed, and the dust, grime and chipped paint on every material.
- `land.js`: terrain with baked sun and sky shade, cliffs, boulders, hoodoos, arches and mesas.
- `water.js`: the flood surface. Mirror, glints, froth and a wake for each car.
- `props.js`: barricades that fly apart, wash markers, gates, braziers, palms, grass and all cloth.
- `fx.js`: dust, spray, sparks, tyre marks, nitro jets and fire.
- `sky.js`, `post.js`: painted sky with its reflection maps, and the HDR finish with bloom, shafts and grade.
- `index.js`: joins the race to the scene, cameras and effects.
- `meta.js`: gallery text, controls and scoring.

## Twelve pillars

It follows the gritty palette in `docs/AAA-12-PILLAR-VISUAL-STANDARD.md` through `src/pbr-craft.js`. High quality uses all twelve.

| Pillar | Where to look |
| --- | --- |
| Procedural noise | Dune ripples, tyre ruts, chipped turquoise paint over rust |
| Normal mapping | Bedded cliffs, boulder cracks, rear louvers, tyre lugs |
| Roughness | Chrome pipes and ram against rust, rubber and sand |
| Ambient occlusion | Wheel wells, underbody and louver slots; baked sky shade on the land |
| Soft shadows | Sun shadow map, plus a contact shadow under each car |
| Subsurface scattering | War flags and banners glow when the sun is behind them |
| Mirror reflections | The four washes reflect sky, cliffs, cars and flames |
| Caustics | Light threads on the pebble bed, wheels and sunken rock |
| Fresnel rim | Spikes, cage, fenders and cliff ridges |
| Volumetric fog | Layered dust in front of the mesas, and the storm |
| Emissive bloom | Nitro jets, supercharger intakes, lamps and braziers |
| Filmic tone mapping | ACES at exposure .74 |

Low quality replaces two of them. There is no live shadow map: the land keeps its baked shade and each car sweeps its own footprint away from the sun. There is no second scene pass for the mirror: the water works out the canyon walls and six car-sized boxes by hand.

## Change it

- Course: edit `bends`, `room`, `bar`, `WASHES`, `JUMPS` and `OBSTACLES` in `sim.js`. The scenery follows. Any edit here changes scores, so saved replays and leaderboards for this game stop matching.
- Light: `SUN` in `air.js` for the race and `POSED` for the portrait. Sky, haze, shade and reflections all follow.
- Paint: pass `accent`. Rival liveries are listed at the top of `index.js`.

## Check it

- `node --test src/games/nitrowash/nitrowash.test.mjs test/nitrowash.test.mjs`
- Start `npx vite --host 127.0.0.1 --port 5399` and open `/scripts/capture.html?game=nitrowash`. Add `&quality=low` for the phone view. Use a real GPU.
