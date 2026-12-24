# Starlight Runway

A co-op fashion atelier and catwalk show for two. Each of three rounds gives both stylists 45 seconds backstage to dress two runway models for the theme on the marquee, then 25 seconds on the catwalk to land every pose. Play the **Duo Couture Show** together or go head to head in **Style-Off**, on one screen, on two devices, or alone with an AI co-stylist.

## Play

| | Move | Action | Alt |
| --- | --- | --- | --- |
| Solo or online | WASD, arrows or stick | Space / A | Shift / B |
| Local player 1 | WASD | F | G |
| Local player 2 | Arrows | N | M |

**Backstage.** Action picks up, places and dresses. Alt works on what you carry: hold it at the sewing machine and let go inside the gold band for a couture finish, or tap it at the dye fountain to step through six dyes. Anywhere else, Alt tosses your garment to your partner, or dashes when your hands are empty. The styling table holds three pieces.

**Catwalk.** Cues slide toward the ring. Tilt for the four directions, press Action for a Signature Pose and Alt for a Twirl. Steer into the drifting spotlight for extra hype. The large last cue is the Duo Finale.

## Scoring

- A look earns up to 100: silhouette 22, dye 16, tailoring 16, four accessories 11 each, and 2 for a complete look.
- **Duo Harmony** needs both looks in theme silhouettes and in two *different* dyes from the theme's palette.
- Three judges give one to five stars each for style, show and theme. Twelve stars or more unlocks a prestige finish for that stylist's later rounds.
- Synced poses pay the team. Two flawless looks lift the curtain early and bank the time.

## Files

| File | Holds |
| --- | --- |
| `sim.js` | The whole show at 60 Hz: movement, stations, cues, judging and both AI stylists |
| `wardrobe.js` | Garments, dyes, themes and scoring rules |
| `index.js` | Game entry: poses, cameras and events turned into effects |
| `models.js` | Skeleton, poses, couture material, generated stand-ins and `createAsset` |
| `world.js` | The three venues, crowd, reflections, lights and post-processing |
| `hud.js`, `audio.js` | Overlay, and the synthesised music and effects |
| `assets.js` | Loads the baked set from `public/starlight/` |

The simulation uses only `+ - * /` and `Math.sqrt` on game values, so two devices given the same inputs stay identical to the last bit. A `null` input hands that stylist to the AI until inputs return. `coopMode`, `subMode`, `localSlot`, `stageId`, `character` and `partner` (or `opponent`) come in through `options`; the venue is only a look and never changes a score.

Without the baked files, as in Node or the single-file offline edition, the game draws generated stand-ins and plays the same.

## Rebuild the art

Needs Blender 5, Python 3, `gltf-transform`, `cwebp`, `ffmpeg`, and MakeHuman's CC0 data. Set `MAKEHUMAN` to a folder with `mhgit/` (the makehuman repository) and `mhpacks/` (the `makehuman_system_assets` and `skins01` asset packs, unpacked); it defaults to `~/opbuild/dl`.

```sh
python3 scripts/starlight/fetch.py ~/.cache/starlight
bash scripts/starlight/set.sh ~/.cache/starlight
blender -b --factory-startup --python-exit-code 3 -P scripts/starlight/bake.py -- ~/.cache/starlight
```

`figure.py` shapes the body and skeleton, `cloth.py` is the tailoring toolkit, `wardrobe.py` cuts the garments and `people.py` paints the four faces.

## Check

```sh
node --test src/games/starlight/starlight.test.mjs
node scripts/starlight/starlight-chrome.mjs --out /tmp/starlight
```

The browser check needs Playwright (`PLAYWRIGHT_PATH` when it is installed elsewhere). It plays a full round in each venue, saves pictures, measures frame rate, and fails on any console or WebGL error. `--venue`, `--mode`, `--versus`, `--slot`, `--size`, `--quality low` and `--touch` narrow it down.

See [CREDITS.md](CREDITS.md) for third-party art.
