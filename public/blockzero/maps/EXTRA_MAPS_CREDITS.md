# Block Zero extra map sources

Bento Depot and Skydeck use original layouts, industrial models, rooftop agaves, signage, flags, lighting and skyline. The olive tree, key, watermelon, tatreez and woven panels use the game's original Test Site print sheet.

## Poly Haven

These assets are [CC0](https://polyhaven.com/license).

- Both maps use [Kloppenheim 06 Pure Sky](https://polyhaven.com/a/kloppenheim_06_puresky), [Concrete Floor Worn 001](https://polyhaven.com/a/concrete_floor_worn_001), [Corrugated Iron 02](https://polyhaven.com/a/corrugated_iron_02) and the normal map from [Fabric Pattern 07](https://polyhaven.com/a/fabric_pattern_07).
- Depot uses [Asphalt 02](https://polyhaven.com/a/asphalt_02) and [Weathered Planks](https://polyhaven.com/a/weathered_planks).
- Skydeck uses [Concrete Pavement](https://polyhaven.com/a/concrete_pavement).

## Type

[Bebas Neue](https://github.com/google/fonts/tree/main/ofl/bebasneue) by Dharma Type and [Noto Kufi Arabic](https://github.com/google/fonts/tree/main/ofl/notokufiarabic) use the SIL Open Font License 1.1. The game ships meshes and printed artwork.

## Rebuilding

Set `BLOCKZERO_SOURCE` to the Test Site source directory with the same `tex`, `poly`, `font` and `hdri` naming conventions. Run `python3 scripts/build-blockzero-extra-maps.py` with Blender 5.3.1, cwebp, glTF Transform, Pillow and Noto Kufi Arabic Bold installed. The default bake uses 64 samples. Set `BLOCKZERO_GPU=CUDA` to match the shipped bake. The menu previews are captures of the game renderer from the manifest menu cameras.
