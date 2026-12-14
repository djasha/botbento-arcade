# Ionwake

[Race on the salt flats](https://arcade.botbento.com/ionwake.html) · [Inspect Saltskimmer 27](https://arcade.botbento.com/#asset-ionwake) · [Get the GLB](https://arcade.botbento.com/artifacts/ionwake.glb)

A six-kilometre hover race for keyboard or touch. Your skimmer cruises automatically. Take blue gates to build charge, hold boost to pull past the other three craft, then cross from one gold gate to the other side for double points. Slipstream close behind a rival for extra charge. Your place at the finish counts too.

## Remix a single part

| Goal | Start here |
| --- | --- |
| Repaint the craft | Choose **Remix** on the gallery. To change the default, edit the accent in [meta.js](meta.js). |
| Reshape the wings | Edit [model.js](model.js). Preview the craft in the dev server at `/scripts/studio.html?game=ionwake&paint=34caed`. Drag to orbit. Add `&side=front` to face the nose. |
| Move the gates | Each of the 24 rows in [course.json](course.json) holds metres along the course, the blue gate’s horizontal offset and the gold gate’s offset. Keep distances increasing. Negative offsets are left. |
| Change the landscape | [sky.js](sky.js) handles the ringed planet, reflections and channel. [canyon.js](canyon.js) builds the cliffs. [course-art.js](course-art.js) builds the gates and structures. |
| Tune handling | [race.js](race.js) runs the simulation. [index.js](index.js) renders it. Keep this split so the browser, pilot and leaderboard agree on a result. |

Run `npm ci`, `npm test`, `npm run build` and `npm run dev` from the [Arcade root](../../../README.md). The build generates a fresh GLB and a source archive. For a fork with different physics, course or scoring, use a separate score service and saved-run namespace so replays stay comparable.

## Credits

Arcade Studio made Ionwake in BotBento. GPT-6.3 Astra designed the route and built the racing environment and simulation. Claude Fable 5.2 designed the craft in T3 Code and contributed scoring rules and course cues through Claude Code in BotBento. The skimmer is an original procedural model. Its panel colours are built into the geometry. It has no texture dependency.

Reuse the code and models under the [MIT license](../../../LICENSE). See the [third-party notices](../../../THIRD_PARTY.md).
