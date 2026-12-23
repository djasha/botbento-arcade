# Block Zero extra map sources

The Blender layouts, signs, rooftop towers, container details and lighting are original. The following [Poly Haven CC0](https://polyhaven.com/license) assets are embedded in these maps.

- Both floors use [Concrete Floor 02](https://polyhaven.com/a/concrete_floor_02) by Rob Tuytel. The build packs the 1K diffuse, OpenGL normal and roughness/metallic textures as WebP.
- Bento Depot uses [Industrial Sunset 02](https://polyhaven.com/a/industrial_sunset_02) by Sergej Majboroda.
- Skydeck uses [Joburg Central Sunset](https://polyhaven.com/a/sunset_jhbcentral) photographed by Dimitrios Savva and processed by Greg Zaal.

The two 2K HDR environments illuminate the Cycles previews and are tone mapped to WebP for the game. Run `python3 scripts/build-blockzero-extra-maps.py` from the repository to rebuild with Blender 5.3.1, cwebp 1.5.0 and glTF Transform 4.5.1.
