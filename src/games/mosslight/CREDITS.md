# Mosslight: credits

Every third-party source is from [Poly Haven](https://polyhaven.com) and licensed [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). CC0 asks for no attribution. We give it because the work deserves it.

`scripts/mosslight/textures.mjs` and `scripts/mosslight/models.mjs` download the sources again. No original file is stored in the repository.

## Surfaces

2K colour, normal and roughness maps, packed as a 1K colour WebP and a 1K WebP holding normal x, normal y and roughness.

| Files in `public/mosslight/tex/` | Asset ID | Author |
| --- | --- | --- |
| `stone_diff.webp`, `stone_nor.webp` | [`worn_rock_natural_01`](https://polyhaven.com/a/worn_rock_natural_01) | Rob Tuytel (processing), Dimitrios Savva (photography) |
| `rock_diff.webp`, `rock_nor.webp` | [`mossy_rock`](https://polyhaven.com/a/mossy_rock) | Rob Tuytel |
| `marble_diff.webp`, `marble_nor.webp` | [`marble_rock_01`](https://polyhaven.com/a/marble_rock_01) | Amal Kumar |
| `ground_diff.webp`, `ground_nor.webp` | [`leafy_grass`](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni |
| `bark_diff.webp`, `bark_nor.webp` | [`bark_willow`](https://polyhaven.com/a/bark_willow) | Dario Barresi (processing), Dimitrios Savva (photography) |

## Skies and light

The upper half of the tone-mapped plate, plus a 128 × 64 HDR for image-based light. The game regrades each sky.

| Files in `public/mosslight/tex/` | Asset ID | Author |
| --- | --- | --- |
| `sky_grove.webp`, `light_grove.hdr` | [`evening_road_01_puresky`](https://polyhaven.com/a/evening_road_01_puresky) | Jarod Guest (sky edits), Sergej Majboroda (original) |
| `sky_aqueduct.webp`, `light_aqueduct.hdr` | [`kloofendal_48d_partly_cloudy_puresky`](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal (original), Jarod Guest (sky edits) |
| `sky_sanctuary.webp`, `light_sanctuary.hdr` | [`kloppenheim_06_puresky`](https://polyhaven.com/a/kloppenheim_06_puresky) | Greg Zaal (original), Jarod Guest (sky edits) |

## Scans inside `public/mosslight/props.glb`

`scripts/mosslight/kit.py` cuts, reduces and recolours these. Only geometry is used, never their textures.

| Used for | Asset ID | Author |
| --- | --- | --- |
| Boulders and cliffs | [`rock_moss_set_01`](https://polyhaven.com/a/rock_moss_set_01) | Kless Gyzen |
| Boulders and cliffs | [`rock_moss_set_02`](https://polyhaven.com/a/rock_moss_set_02) | Kless Gyzen |
| Statues | [`marble_bust_01`](https://polyhaven.com/a/marble_bust_01) | Rico Cilliers |
| Carved bull heads | [`bull_head`](https://polyhaven.com/a/bull_head) | Tina |
| Stumps and roots | [`tree_stump_01`](https://polyhaven.com/a/tree_stump_01) | Rob Tuytel |

## Made for this game

Pip, Lumi, the Stone Guardian, plants, masonry, machines, shaders, story, sound and music are original. The sprites and plants are modelled by the Blender scripts in `scripts/mosslight/`. All sound is synthesized in the browser. No generated images or generated models are used.
