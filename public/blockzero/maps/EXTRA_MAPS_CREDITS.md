# Block Zero maps

The Test Site houses, drivable-lane layout, walk-through bus, armored delivery truck, street furniture layout, signs and test dummies were made for Block Zero. Bento Depot and Skydeck use original layouts, industrial structures, service buildings and a shared exterior terrain mesh. The game uses simplified models and new texture atlases from the Arcade asset catalog. See [the third-party credits](../../../THIRD_PARTY.md) for individual authors, links and licenses.

## Environment lighting

The reflection probes and sky panoramas come from [Goegap](https://polyhaven.com/a/goegap), [Shanghai Riverside](https://polyhaven.com/a/shanghai_riverside) and [Homecoming Center Rooftop](https://polyhaven.com/a/homecoming_center_rooftop). The upper skies use [Kloppenheim](https://polyhaven.com/a/kloppenheim_06_puresky), [Industrial Sunset](https://polyhaven.com/a/industrial_sunset_02) and [Sunset JHB Central](https://polyhaven.com/a/sunset_jhbcentral). Poly Haven distributes these assets under [CC0](https://polyhaven.com/license).

## Canyon Outpost and Coastal Meridian

The desert uses Goegap. The harbor uses [Drakensberg Solitary Mountain](https://polyhaven.com/a/drakensberg_solitary_mountain) from Poly Haven. The field equipment and backdrop credits in [THIRD_PARTY.md](../../../THIRD_PARTY.md) list all adapted models, materials and skies.

To rebuild these two maps, set `WEB` to the verified web pack and `WORK` to a scratch directory. Use Python with NumPy, OpenCV and Pillow, and install the glTF Transform CLI. The cards use the matching 1080p captures in `docs/performance/blockzero-pass5`.

```sh
python3 scripts/blockzero/regions.py "$WEB" "$WORK"
for map in canyonoutpost coastalmeridian; do
  node scripts/blockzero/dress.mjs "$WEB" "$map"
  node scripts/blockzero/dress.mjs "$WEB" "$map-detail"
done
node scripts/blockzero/region-cards.mjs
```

## Rebuilding

Use Blender 5.3.1, cwebp, glTF Transform and the source tree described in `scripts/build-blockzero-assets.py`. The shipped Cycles bakes use CUDA at 128 samples for Test Site and 96 samples for Depot and Skydeck. The exterior props come from the Arcade catalog's web export at `3350d75`.

```sh
export BLOCKZERO_GPU=CUDA
blender -b --factory-startup -P scripts/build-blockzero-assets.py -- map --samples 128 --source "$BLOCKZERO_SOURCE"
blender -b --factory-startup -P scripts/build-blockzero-assets.py -- outskirts --source "$BLOCKZERO_SOURCE"
SAMPLES=96 python3 scripts/build-blockzero-extra-maps.py
node scripts/blockzero/dress.mjs "$ARCADE_PACK/web"
node scripts/blockzero-chrome.mjs --previews --covers
```

The capture script uses a running Vite build. Point BASE at its loopback URL. The catalog's original Rocketbox files go under `av/` in the operator build directory. The two additional cloud and model rendering passes are independent of gameplay collision.

## Verdant Nexus and Neo Rebirth

Block Zero supplies the original layouts, window lighting, bilingual artwork and the modular buildings around the playable routes. The lettering uses DejaVu Sans and DejaVu Sans Mono. Verdant Nexus reuses the game's Cyber-Rover and Cyber-Heli for parked vehicles.

### Poly Haven sources

[Poly Haven](https://polyhaven.com/license) distributes these scans, panoramas and models under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The builders start from 2K colour, OpenGL normal and packed occlusion, roughness and metalness maps. They grade and downsample each surface for its streaming budget.

- Both maps combine [asphalt_pit_lane](https://polyhaven.com/a/asphalt_pit_lane) by Dimitrios Savva with fractures from [cracked_concrete_02](https://polyhaven.com/a/cracked_concrete_02) by Charlotte Baglioni. The latter also supplies wear on the lane markings.
- The cast walls use [concrete_wall_006](https://polyhaven.com/a/concrete_wall_006) by Dario Barresi and Charlotte Baglioni. Rob Tuytel's [dirty_concrete](https://polyhaven.com/a/dirty_concrete) supplies the lobby slabs and the weathering on signs.
- Stairs, housings and freight use [rusty_metal_02](https://polyhaven.com/a/rusty_metal_02) by Rob Tuytel and [rusty_corrugated_iron](https://polyhaven.com/a/rusty_corrugated_iron) by Charlotte Baglioni. Verdant Nexus also reuses the Apex GT conversion of [metal_plate_02](https://polyhaven.com/a/metal_plate_02) by Rob Tuytel.
- The mountains and coastline use [cliff_side](https://polyhaven.com/a/cliff_side) by James Ray Cock, Jenelle van Heerden and Dario Barresi. Verdant Nexus uses [brown_mud_leaves_01](https://polyhaven.com/a/brown_mud_leaves_01) by Rob Tuytel for its forest floor and [pine_bark](https://polyhaven.com/a/pine_bark) by Dimitrios Savva for its trunks.
- Verdant Nexus uses [evening_road_01_puresky](https://polyhaven.com/a/evening_road_01_puresky) by Sergej Majboroda and Jarod Guest. Neo Rebirth uses [shanghai_bund](https://polyhaven.com/a/shanghai_bund) by Greg Zaal. Each 2K HDR panorama supplies its map's sky and reflection probe. Both appear in the billboard artwork.
- The woodland atlas uses [pine_tree_01](https://polyhaven.com/a/pine_tree_01), [fir_tree_01](https://polyhaven.com/a/fir_tree_01), [jacaranda_tree](https://polyhaven.com/a/jacaranda_tree), [fern_02](https://polyhaven.com/a/fern_02), [grass_medium_01](https://polyhaven.com/a/grass_medium_01) and [pine_sapling_small](https://polyhaven.com/a/pine_sapling_small) by Rob Tuytel and Rico Cilliers. The simplified [namaqualand_boulder_03](https://polyhaven.com/a/namaqualand_boulder_03) by Jenelle van Heerden and Dario Barresi retains its original UVs.

### Facades

Lennart Demes publishes [Facade021A](https://ambientcg.com/a/Facade021A), [Facade022A](https://ambientcg.com/a/Facade022A), [Facade024A](https://ambientcg.com/a/Facade024A) and [Facade025A](https://ambientcg.com/a/Facade025A) under [ambientCG's CC0 license](https://docs.ambientcg.com/license/). Verdant Nexus uses all four photographs for its office towers. Neo Rebirth uses Facade025A for its skyline and window ribbons.

### Artist-made buildings and props

These Sketchfab models come from the [Objaverse archive](https://huggingface.co/datasets/allenai/objaverse) under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The exports retain each source link, author and license on the `streetscape` node. We selected parts of the models, resized them, simplified meshes, adjusted materials and packed colour and emission into shared WebP textures. The new skyline uses the office facades listed above on the stepped towers.

| Model | Artist | Sketchfab UID | Use |
| --- | --- | --- | --- |
| [Future Brutalism](https://sketchfab.com/3d-models/future-brutalism-c9043d3066954260aef09877526f5b16) | [Vishchun](https://sketchfab.com/vishchun) | `c9043d3066954260aef09877526f5b16` | Nine stepped towers and roof sections on both maps |
| [Cyberpunk building test](https://sketchfab.com/3d-models/cyberpunk-building-test-92a9fab2c7e64bccbc0511be0096994e) | [ul1tka](https://sketchfab.com/ul1tka) | `92a9fab2c7e64bccbc0511be0096994e` | High-rises with revised rooftop artwork on both maps |
| [Game Ready Japanese Small Vertical Neon Sign](https://sketchfab.com/3d-models/game-ready-japanese-small-vertical-neon-sign-5849c107ecb7472bb1eef028f5b97f0d) | [Alex Bes](https://sketchfab.com/alexbescg) | `5849c107ecb7472bb1eef028f5b97f0d` | Vertical shop signs with amber tubes on both maps |
| [Neon Signs Billboard Japanese Vaporwave Shibuya](https://sketchfab.com/3d-models/neon-signs-billboard-japanese-vaporwave-shibuya-f4fb7741b2a94ae3938355c1c34554a8) | [Diego T. Yamaguchi (freshlybaked)](https://sketchfab.com/freshlybaked) | `f4fb7741b2a94ae3938355c1c34554a8` | Frames, trusses and fixtures for original advertisements on both maps |
| [Cyberpunk WallComputer](https://sketchfab.com/3d-models/cyberpunk-wallcomputer-f13930bcb012407bb11360f2861b6536) | [ribot02](https://sketchfab.com/ribot02) | `f13930bcb012407bb11360f2861b6536` | Wall terminals at both entrances and in the Verdant lobby |
| [noodle box vending machine](https://sketchfab.com/3d-models/noodle-box-vending-machine-3f1e626ed7374579ac6aa51b37a26eae) | [thekillinggmoon](https://sketchfab.com/denizkarincaoglu) | `3f1e626ed7374579ac6aa51b37a26eae` | Inset noodle dispensers at both entrances |
| [Sci-Fi Tower](https://sketchfab.com/3d-models/sci-fi-tower-c271103cd2f84ed3992baeda6416bbb0) | [Jonathan](https://sketchfab.com/jonathan.leclerc96) | `c271103cd2f84ed3992baeda6416bbb0` | Verdant tower crowns |
| [Traffic Lights (Street Assets Vol. 02)](https://sketchfab.com/3d-models/traffic-lights-street-assets-vol-02-ab3efdd259a54d4aba5f878eacbe3f20) | [Alt](https://sketchfab.com/whisper.alt) | `ab3efdd259a54d4aba5f878eacbe3f20` | Verdant junction signals, concept by Won Jun Tae |
| [Cyberpunk Desk](https://sketchfab.com/3d-models/cyberpunk-desk-8bc4ca48b2e244ff8b5ba714a2ec1963) | [Cisco](https://sketchfab.com/Ciscow) | `8bc4ca48b2e244ff8b5ba714a2ec1963` | Verdant lobby workstation built into the security counter |
| [Dumpster (CyberPunk) Game Assets](https://sketchfab.com/3d-models/dumpster-cyberpunk-game-assets-b0d0304c927b450d904163fa43978519) | [EXHALE](https://sketchfab.com/design.ruben) | `b0d0304c927b450d904163fa43978519` | Verdant service lane bins |
| [Dirty car](https://sketchfab.com/3d-models/dirty-car-da77a8c75ddd4d7a8391912ba35735b8) | [3D Error 404](https://sketchfab.com/3DError404) | `da77a8c75ddd4d7a8391912ba35735b8` | Verdant parked car in an existing service bay |

### Rebuilding the art on CPU

Install the project dependencies, glTF Transform CLI, DejaVu fonts, curl, Chromium and Playwright. Set `CHROMIUM` to the browser executable and `BZ_PLAYWRIGHT` to the Playwright module entry point if using external installations. Python needs NumPy, Pillow with RAQM, OpenCV, Numba, fast-simplification, SciPy and Shapely 2.1 or later.

The default exports leave the game layout, collision data and navigation meshes untouched. Downloads and intermediate files stay under the scratch directory. The optional capture run verifies SwiftShader and writes six 1080p views and both map cards.

```sh
export TMPDIR="$HOME/.cache/botbento-scratch"
mkdir -p "$TMPDIR"
export LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES=""
export PYTHONPYCACHEPREFIX="$TMPDIR/pycache" NUMBA_CACHE_DIR="$TMPDIR/numba"
python3 scripts/blockzero/verdant.py
python3 scripts/blockzero/neorebirth.py
BZ_WAVE21C_CAPTURE=1 node --test test/blockzero-wave21c-photoreal-maps.test.mjs
```

## Neon Quay and Chrome Helix

Both maps use the [Poly Haven scans credited above](#poly-haven-sources) under CC0. The wet pavement combines `asphalt_pit_lane` with `cracked_concrete_02`. Walls and slabs use `concrete_wall_006` and `dirty_concrete`. Cargo, doors and fittings use `rusty_corrugated_iron`, `rusty_metal_02` and `metal_plate_02`. The 2K colour maps for pavement, walls and cargo have 512 px OpenGL normals and 256 px packed occlusion, roughness and metalness. Smaller fittings use reduced scans.

- Both maps use [Rough Linen](https://polyhaven.com/a/rough_linen) by colormass (photography) and Rico Cilliers (processing) for the flags. The lighting shader samples a patch of the 2K scan packed into the sign atlas.
- Neon Quay uses Greg Zaal's [Shanghai Bund](https://polyhaven.com/a/shanghai_bund) and Lennart Demes' [Facade025A](https://ambientcg.com/a/Facade025A).
- Chrome Helix uses Sergej Majboroda's [Night Bridge](https://polyhaven.com/a/night_bridge) and Lennart Demes' [Facade022A](https://ambientcg.com/a/Facade022A).
- Both [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://docs.ambientcg.com/license/) publish these sources under CC0. Each 2K HDR panorama supplies a graded 2048 × 1024 sky and a filtered 256 × 128 linear HDR probe. The original display artwork also uses Shanghai Bund and [Evening Road 01](https://polyhaven.com/a/evening_road_01_puresky) by Sergej Majboroda and Jarod Guest, with DejaVu Sans and DejaVu Sans Mono lettering.

The [Sketchfab model table](#artist-made-buildings-and-props) provides the original links, artist profiles and Objaverse UIDs for the following [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) adaptations. Both prop GLBs embed their own source lists on the `streetscape` node. We selected components, scaled and simplified the meshes, adjusted their materials and combined them into shared colour and emission atlases.

| Model | Artist | Adaptation |
| --- | --- | --- |
| Future Brutalism | Vishchun | Nine skyline modules per map with new photographic facades |
| Cyberpunk building test | ul1tka | High-rises with district lettering |
| Game Ready Japanese Small Vertical Neon Sign | Alex Bes | Shop and lounge signs with amber tubes |
| Neon Signs Billboard Japanese Vaporwave Shibuya | Diego T. Yamaguchi (freshlybaked) | Trusses and fixtures only, with original Block Zero screens |
| Cyberpunk WallComputer | ribot02 | Market and bridge terminals |
| noodle box vending machine | thekillinggmoon | Inset vending units |
| Traffic Lights [Street Assets Vol. 02] | Alt, concept by Won Jun Tae | Signals on street poles and bridge supports |
| Dumpster (CyberPunk) Game Assets | EXHALE | Bins fitted to existing cover |
| Dirty car | 3D Error 404 | Neon Quay only, parked in the existing car footprints |

Use the [CPU build dependencies](#rebuilding-the-art-on-cpu) above. The exporter reuses verified cached sources and checks the reconstructed layout against the published manifest. The optional SwiftShader capture regenerates both cards and the four full-HD views in `docs/performance/blockzero-wave22c`.

```sh
export TMPDIR="$HOME/.cache/botbento-scratch/wave22c"
mkdir -p "$TMPDIR"
export LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES=""
export PYTHONPYCACHEPREFIX="$TMPDIR/pycache" NUMBA_CACHE_DIR="$TMPDIR/numba"
python3 scripts/blockzero/night_maps.py
BZ_WAVE22C_CAPTURE=1 node --test test/blockzero-wave22c-neonquay-chromehelix.test.mjs
```

## Frost Station and Olive Citadel

Wave 23A uses [Poly Haven](https://polyhaven.com/license) assets released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The exporter grades the 2K scans and filters the normal and packed occlusion, roughness and metalness maps separately. Snow, slush, bunker walls, rusty steel, cobbles and both masonry finishes retain 2048 × 2048 colour. Smaller details use reduced tiles.

### Frost Station

- Rob Tuytel made [Snow 02](https://polyhaven.com/a/snow_02), [Snow 03](https://polyhaven.com/a/snow_03), [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02), [Metal Plate 02](https://polyhaven.com/a/metal_plate_02) and [Dirty Concrete](https://polyhaven.com/a/dirty_concrete). The last two use the existing metal plate conversion and added deck wear respectively.
- Charlotte Baglioni made [Cracked Concrete 02](https://polyhaven.com/a/cracked_concrete_02) and [Rusty Corrugated Iron](https://polyhaven.com/a/rusty_corrugated_iron). She photographed [Concrete Wall 006](https://polyhaven.com/a/concrete_wall_006), processed by Dario Barresi.
- [Fir Tree 01](https://polyhaven.com/a/fir_tree_01) by Rob Tuytel (photography) and Rico Cilliers (modeling) supplies the snow-dusted tree silhouettes. The station lettering uses DejaVu Sans and DejaVu Sans Mono.
- The equipment atlas combines [Portable Generator](https://polyhaven.com/a/portable_generator) by James Ray Cock, [Barrel 03](https://polyhaven.com/a/barrel_03) by Serhii Khromov and [Concrete Road Barrier 02](https://polyhaven.com/a/concrete_road_barrier_02) by Amal Kumar.

### Olive Citadel

- Rob Tuytel made [Sandstone Blocks 05](https://polyhaven.com/a/sandstone_blocks_05), [Castle Brick 01](https://polyhaven.com/a/castle_brick_01), [Cobblestone Floor 08](https://polyhaven.com/a/cobblestone_floor_08) and [Brown Mud Leaves 01](https://polyhaven.com/a/brown_mud_leaves_01).
- [Bark Willow](https://polyhaven.com/a/bark_willow) by Dimitrios Savva (photography) and Dario Barresi (processing) supplies the bark and wood grain. The olive trees combine original leaf sprays with a recoloured crown rendered from [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree) by Rico Cilliers with guidance from Rob Tuytel.
- The awnings and animated flags share a tile from [Rough Linen](https://polyhaven.com/a/rough_linen) by colormass (photography) and Rico Cilliers (processing).
- The market atlas combines [Wooden Crate 01](https://polyhaven.com/a/wooden_crate_01) and [Antique Ceramic Vase 01](https://polyhaven.com/a/antique_ceramic_vase_01) by James Ray Cock, [Ceramic Pot](https://polyhaven.com/a/ceramic_pot) by Aron Łyczek and [Jug 01](https://polyhaven.com/a/jug_01) by Kuutti Siitonen.

### Shared highland sources and rebuild

[Cliff Side](https://polyhaven.com/a/cliff_side) by James Ray Cock and Dario Barresi (photography) and Jenelle van Heerden (processing) covers the outcrops and three distant ridges on both maps. [Snow Field (Pure Sky)](https://polyhaven.com/a/snow_field_puresky) and [Evening Road 01 (Pure Sky)](https://polyhaven.com/a/evening_road_01_puresky) by Sergej Majboroda (originals) and Jarod Guest (sky edits) supply the respective 2048 × 1024 skies and 256 × 128 linear HDR reflection probes.

The exporter simplifies and resizes the prop meshes, omits the generator dial cover, tints the jug and vase, and batches each map's props into one indexed mesh with colour, normal and packed material atlases. Each `streetscape` node records the source links, authors and license. The normal art build checks the published layout and leaves the manifests and navigation files intact.

Use the [CPU build dependencies](#rebuilding-the-art-on-cpu) above. The optional Playwright step regenerates both cards and four full-HD views and measures the Neo Rebirth port camera on SwiftShader.

```sh
export TMPDIR="$HOME/.cache/botbento-scratch/wave23a"
mkdir -p "$TMPDIR"
export LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES=""
export PYTHONPYCACHEPREFIX="$TMPDIR/pycache" NUMBA_CACHE_DIR="$TMPDIR/numba"
python3 scripts/blockzero/highlands.py
BZ_WAVE23A_CAPTURE=1 node --test test/blockzero-wave23a-frost-citadel-perf.test.mjs
```

## Wave 24A · Canyon Outpost, Coastal Meridian and Spire District

These three editions retain the published terrain, collision, spawns, objectives and routes. The visual exporter reads the original meshes and catalog atlases at `b2495d0`. The [catalog credits](../../../THIRD_PARTY.md) still apply to the retained field equipment, vehicles, buildings, plants and street furniture. The sources below cover the new surface treatments, skies and props and supersede the earlier sky and material selections for these maps.

### Poly Haven materials, models and light

[Poly Haven](https://polyhaven.com/license) publishes these assets under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The primary tiles use 2048 × 2048 colour, 512 × 512 tangent normals and 256 × 256 packed occlusion, roughness and metalness. Smaller samples cover secondary trim and model atlases. The exporter adjusts colour, contrast, normal strength and roughness, blends the gravel and fracture masks, and resizes the results for WebP.

- All three arenas use [Weathered Planks](https://polyhaven.com/a/weathered_planks) by Dimitrios Savva (photography) and Dario Barresi (processing), [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02) by Rob Tuytel and [Cracked Concrete 02](https://polyhaven.com/a/cracked_concrete_02) by Charlotte Baglioni. The awnings and animated flags share [Rough Linen](https://polyhaven.com/a/rough_linen) by colormass (photography) and Rico Cilliers (processing).
- Canyon Outpost and Coastal Meridian use [Concrete Wall 006](https://polyhaven.com/a/concrete_wall_006) by Charlotte Baglioni (photography) and Dario Barresi (processing), [Dirty Concrete](https://polyhaven.com/a/dirty_concrete) by Rob Tuytel and [Rusty Corrugated Iron](https://polyhaven.com/a/rusty_corrugated_iron) by Charlotte Baglioni. [Gravelly Sand](https://polyhaven.com/a/gravelly_sand) and [Sandy Gravel 02](https://polyhaven.com/a/sandy_gravel_02) are by Dario Barresi. [Cliff Side](https://polyhaven.com/a/cliff_side) is by James Ray Cock and Dario Barresi (photography) and Jenelle van Heerden (processing). Canyon also uses [Rock Face 03](https://polyhaven.com/a/rock_face_03) by Dario Barresi (photography) and Rico Cilliers (processing).
- Coastal Meridian and Spire District use [Asphalt Pit Lane](https://polyhaven.com/a/asphalt_pit_lane) by Dimitrios Savva and [White Stucco](https://polyhaven.com/a/white_stucco) by Amal Kumar. Spire also uses [Red Brick 03](https://polyhaven.com/a/red_brick_03) by Rob Tuytel and [Concrete Pavers 02](https://polyhaven.com/a/concrete_pavers_02) by Amal Kumar.
- The bunker and harbor stacks combine [Wooden Crate 01](https://polyhaven.com/a/wooden_crate_01) by James Ray Cock and [Barrel 03](https://polyhaven.com/a/barrel_03) by Serhii Khromov. The bunker kit also includes [Concrete Road Barrier 02](https://polyhaven.com/a/concrete_road_barrier_02) by Amal Kumar.
- Canyon uses [Goegap](https://polyhaven.com/a/goegap) by Greg Zaal. Coastal uses [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal (original) and Jarod Guest (sky edits). Spire uses [Qwantani Sunset (Pure Sky)](https://polyhaven.com/a/qwantani_sunset_puresky) by Greg Zaal (photography) and Jarod Guest (processing). Each panorama is aligned to the existing sun, tinted and converted to a 2048 × 1024 display sky and a 256 × 128 linear HDR reflection probe.

Spire's five tower photographs are [Facade021A](https://ambientcg.com/a/Facade021A), [Facade022A](https://ambientcg.com/a/Facade022A), [Facade023A](https://ambientcg.com/a/Facade023A), [Facade024A](https://ambientcg.com/a/Facade024A) and [Facade025A](https://ambientcg.com/a/Facade025A) by Lennart Demes, published under [ambientCG's CC0 license](https://docs.ambientcg.com/license/). The exporter derives window and masonry masks from their luminance. Original station signs and storefront lettering use DejaVu Sans Bold.

### Artist models

The following Sketchfab models come from the Objaverse archive under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The source links include the individual model IDs. The GLB nodes also retain the source, creator and license.

| Model | Artist | Adaptation |
| --- | --- | --- |
| [Sandbags](https://sketchfab.com/3d-models/sandbags-8cda4370170746d393aa311a7c080c50) | [Evan](https://sketchfab.com/Evanz) | Canyon's existing simplified sandbag mesh now uses resampled original normals and roughness in the field atlas. |
| [noodle box vending machine](https://sketchfab.com/3d-models/noodle-box-vending-machine-3f1e626ed7374579ac6aa51b37a26eae) | [thekillinggmoon](https://sketchfab.com/denizkarincaoglu) | Selected dispenser parts with illuminated fronts inset into the Spire arcades. |
| [Dumpster (CyberPunk) Game Assets](https://sketchfab.com/3d-models/dumpster-cyberpunk-game-assets-b0d0304c927b450d904163fa43978519) | [EXHALE](https://sketchfab.com/design.ruben) | Reduced and resized street bins along the Spire service walls. |
| [Traffic Lights (Street Assets Vol. 02)](https://sketchfab.com/3d-models/traffic-lights-street-assets-vol-02-ab3efdd259a54d4aba5f878eacbe3f20) | [Alt](https://sketchfab.com/whisper.alt), concept by Won Jun Tae | Signal heads and arms suspended from custom brackets above the avenue. |

The exporter simplifies and fits the selected models to the architecture, rescales their UVs and batches them into one indexed `streetscape` mesh per map with colour, normal and packed material atlases. Spire also uses an emissive atlas.

### Rebuilding the three arenas

Use the [CPU build dependencies](#rebuilding-the-art-on-cpu) and a checkout with `b2495d0` available in its Git history. The optional capture step uses Playwright and Chromium with SwiftShader to regenerate the cards and six full-HD views.

```sh
export TMPDIR="$HOME/.cache/botbento-scratch/wave24a"
mkdir -p "$TMPDIR"
export LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES=""
export PYTHONPYCACHEPREFIX="$TMPDIR/pycache" NUMBA_CACHE_DIR="$TMPDIR/numba"
python3 scripts/blockzero/frontiers.py
BZ_WAVE24A_CAPTURE=1 node --test test/blockzero-wave24a-canyon-coastal-spire.test.mjs
```

## Wave 25A · Bento Depot, Skydeck and Test Site

This pass replaces the original skies, probes and primary finishes for the three lightmapped arenas. It retains the original geometry, light charts and gameplay layout. The [catalog credits](../../../THIRD_PARTY.md) continue to apply to the baked furniture, interior finishes and surrounding scenery. Skydeck uses the existing instanced city with [Facade021A](https://ambientcg.com/a/Facade021A), [Facade022A](https://ambientcg.com/a/Facade022A), [Facade023A](https://ambientcg.com/a/Facade023A), [Facade024A](https://ambientcg.com/a/Facade024A) and [Facade025A](https://ambientcg.com/a/Facade025A) by Lennart Demes under [ambientCG's CC0 license](https://docs.ambientcg.com/license/).

### Photographic materials and illumination

[Poly Haven](https://polyhaven.com/license) publishes these scans and panoramas under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Each primary tile combines 2048 × 2048 colour, a 512 × 512 OpenGL tangent normal and 256 × 256 packed occlusion, roughness and metalness. The exporter grades the scans for the existing vertex colours and adjusts the surface relief and wetness. It aligns each sky to the baked sun and converts the result into a 2048 × 1024 upper hemisphere and a 256 × 128 linear HDR reflection probe with ground bounce.

- Rob Tuytel made [Dirty Concrete](https://polyhaven.com/a/dirty_concrete) and [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02) for the dock apron, rooftop deck and painted steel.
- Charlotte Baglioni made [Rusty Corrugated Iron](https://polyhaven.com/a/rusty_corrugated_iron) and [Cracked Concrete 02](https://polyhaven.com/a/cracked_concrete_02), used on all three maps. She photographed [Concrete Wall 006](https://polyhaven.com/a/concrete_wall_006), processed by Dario Barresi, for Depot and Test Site.
- Dimitrios Savva made [Asphalt Pit Lane](https://polyhaven.com/a/asphalt_pit_lane) for Skydeck and Test Site. He photographed [Weathered Planks](https://polyhaven.com/a/weathered_planks), processed by Dario Barresi, for Depot and Test Site.
- Depot uses [Evening Road 01 (Pure Sky)](https://polyhaven.com/a/evening_road_01_puresky) by Sergej Majboroda and Jarod Guest. Skydeck uses [Qwantani Dusk 2 (Pure Sky)](https://polyhaven.com/a/qwantani_dusk_2_puresky) by Greg Zaal and Jarod Guest. Test Site uses [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest.

### Rebuilt equipment atlases

The exporter resamples the catalog artists' original textures into the previously fitted model variants. It adds relief and cavity shading, adjusts the metal and roughness channels and shades the feet of heavy equipment. The following credits cover the four updated prop packs. Each model node includes its source URL, artist and license.

Poly Haven models under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

| Model | Artist |
| --- | --- |
| [Ammo Box](https://polyhaven.com/a/ammo_box) | DanKit |
| [Barrel_01](https://polyhaven.com/a/Barrel_01) | Jorge Camacho |
| [Bolt Action Rifle 7.62](https://polyhaven.com/a/bolt_action_rifle_7_62) | Mateusz Sadek |
| [Concrete Road Barrier 02](https://polyhaven.com/a/concrete_road_barrier_02) | Amal Kumar |
| [Exterior Aircon Unit](https://polyhaven.com/a/exterior_aircon_unit) | Monsta3D |
| [Flood Lights](https://polyhaven.com/a/flood_lights) | James Ray Cock |
| [Modular Airduct Circular 01](https://polyhaven.com/a/modular_airduct_circular_01) | Riley Queen |
| [Modular Airduct Rectangular 01](https://polyhaven.com/a/modular_airduct_rectangular_01) | James Ray Cock |
| [Modular Chainlink Fence](https://polyhaven.com/a/modular_chainlink_fence) | James Ray Cock, Amal Kumar |
| [Modular Electric Cables](https://polyhaven.com/a/modular_electric_cables) | Kuutti Siitonen |
| [Modular Electricity Poles](https://polyhaven.com/a/modular_electricity_poles) | James Ray Cock |
| [Modular Factory Facade](https://polyhaven.com/a/modular_factory_facade) | James Ray Cock |
| [Modular Fire Escape](https://polyhaven.com/a/modular_fire_escape) | Juniix |
| [Modular Industrial Pipes 01](https://polyhaven.com/a/modular_industrial_pipes_01) | Jorge Camacho |
| [Modular Metal Gutter](https://polyhaven.com/a/modular_metal_gutter) | Maxim Domnin |
| [Modular Urban Apartments Facade](https://polyhaven.com/a/modular_urban_apartments_facade) | James Ray Cock |
| [Mountainside](https://polyhaven.com/a/mountainside) | Dario Barresi, Rico Cilliers |
| [Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02) | Greg Zaal, Rico Cilliers |
| [Namaqualand Boulder 04](https://polyhaven.com/a/namaqualand_boulder_04) | Jenelle van Heerden |
| [Namaqualand Cliff 01](https://polyhaven.com/a/namaqualand_cliff_01) | Jenelle van Heerden, Rico Cilliers |
| [Namaqualand Cliff 02](https://polyhaven.com/a/namaqualand_cliff_02) | Dario Barresi, Rico Cilliers |
| [Old Military Crate](https://polyhaven.com/a/old_military_crate) | Jack Mavar |
| [Old Tyre](https://polyhaven.com/a/old_tyre) | MP |
| [Overhead Crane](https://polyhaven.com/a/overhead_crane) | Timothy3D |
| [Portable Generator](https://polyhaven.com/a/portable_generator) | James Ray Cock |
| [Power Box 01](https://polyhaven.com/a/power_box_01) | Rico Cilliers, Yann Kervran |
| [Rock Face 01](https://polyhaven.com/a/rock_face_01) | Dario Barresi |
| [Rollershutter Door](https://polyhaven.com/a/rollershutter_door) | MP |
| [Rollershutter Window 01](https://polyhaven.com/a/rollershutter_window_01) | MP |
| [Rollershutter Window 02](https://polyhaven.com/a/rollershutter_window_02) | MP |
| [Searsia Lucida](https://polyhaven.com/a/searsia_lucida) | James Ray Cock, Jenelle van Heerden |
| [Security Camera 01](https://polyhaven.com/a/security_camera_01) | Alexander Otterbeck, Yann Kervran |
| [Security Light](https://polyhaven.com/a/security_light) | Maximilian Schuster |
| [Service Pistol](https://polyhaven.com/a/service_pistol) | Mateusz Sadek |
| [Shrub 04](https://polyhaven.com/a/shrub_04) | Rico Cilliers |
| [Utility Box 02](https://polyhaven.com/a/utility_box_02) | James Ray Cock |

Sketchfab models from Objaverse under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)

| Model | Artist |
| --- | --- |
| [Arabic Palmtree](https://sketchfab.com/3d-models/arabic-palmtree-d76f0654b92d4cf994b528555525219b) | gelmi.com.br |
| [Burned-out Cars](https://sketchfab.com/3d-models/burned-out-cars-701066df6b914fd08318524c7ccd96a7) | Renafox |
| [Classic Shipping Container (Free/Gameready)](https://sketchfab.com/3d-models/classic-shipping-container-freegameready-772f4be391a245f699c54e6cf157c58d) | Sebastian Webster |
| [Forklift Truck](https://sketchfab.com/3d-models/forklift-truck-060f3f8bc7de4e6ca2f348d414702e9d) | louis-muir |
| [Freight shipping container - Rusted](https://sketchfab.com/3d-models/freight-shipping-container-rusted-2b787d1a02174d0bbca9eac34eb3a486) | Sousinho |
| [Generic civil service vehicles pack](https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465) | Comrade1280 |
| [Generic passenger car pack](https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5) | Comrade1280 |
| [Kamaz 5330](https://sketchfab.com/3d-models/kamaz-5330-e86a62f4b8c84e03b2c6e32c51474bc7) | Brout |
| [MD '84 Armored - Low poly model](https://sketchfab.com/3d-models/md-84-armored-low-poly-model-26e809cce40e4359a3199649f12ef295) | Daniel Zhabotinsky |
| [Military Truck](https://sketchfab.com/3d-models/military-truck-d3a85af5faef4fddb217b3fce073614c) | Raphael Escamilla |
| [Sandbags](https://sketchfab.com/3d-models/sandbags-8cda4370170746d393aa311a7c080c50) | Evan |
| [Shotgun MR-133 (animated)](https://sketchfab.com/3d-models/shotgun-mr-133-animated-567b79c2367e4b0d8090a1bafd7cafcc) | VITALIY MARUSEV |
| [SLR AR-15](https://sketchfab.com/3d-models/slr-ar-15-429b6ef8516b46dca8992e78c4bf7a55) | AlexFinsher |
| [SMG-M32](https://sketchfab.com/3d-models/smg-m32-3a5f98f75e804e5888379cbe640cc883) | Frostoise |

### CPU rebuild and visual checks

Use the [CPU build dependencies](#rebuilding-the-art-on-cpu), Git history containing `6c1977a` and the Arcade web pack used by `dress.mjs`. Set `ARCADE_PACK` to the folder containing `manifest.json`, `web/report.json` and the catalog GLBs. The exporter uses the meshoptimizer package from the glTF Transform CLI for vertex colours and projected paint coordinates. Depot and Skydeck use `TEXCOORD_2` for the paint scan so that panel dimensions and light charts remain intact on the first two channels. The exporter reuses the cached 2K Poly Haven scans or retrieves missing channels through the shared downloader. No Blender bake is needed.

```sh
export LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES=""
python3 scripts/blockzero/classic_arenas_pbr.py
BZ_WAVE25A_CAPTURE=1 node --test test/blockzero-wave25a-classic-arenas-pbr.test.mjs
```

The capture step uses Playwright and Chromium with SwiftShader. Set `BZ_PLAYWRIGHT` and `CHROMIUM` to their local paths if needed. It updates the three lobby previews and the six 1080p views in `docs/performance/blockzero-wave25a`. With only `BZ_PLAYWRIGHT` set, the test checks the draw budgets without writing images.
