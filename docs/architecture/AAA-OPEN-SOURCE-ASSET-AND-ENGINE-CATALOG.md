# Open-source 3D asset and engine catalog

Checked on 23 December 2026. Every model, material and sky below was downloaded, converted and opened by the tools in `scripts/assets/`. Triangle counts and sizes are measured from the finished files, not copied from store pages.

![Terrain, cliffs, building parts and horizons](../assets-catalog/terrain-buildings-horizons.webp)
![Skies and mountain vistas in three.js](../assets-catalog/horizon-check.webp)

More sheets: [operators and weapons](../assets-catalog/operators-weapons.webp), [vehicles, props and materials](../assets-catalog/vehicles-props-materials.webp), [operators running in three.js](../assets-catalog/three-js-check.webp).

## Get the files

```sh
node scripts/assets/build-pack.mjs                       # everything
node scripts/assets/build-pack.mjs --only sky_goegap,vista_sierra,cliff_wall,sandy_gravel_02
```

Files land in `/tmp/botbento-asset-pack/web/` (103 MB in total). GLBs are at the top, texture sets are in `tex/`, and names already fit the Worker's art route. Rebuilding from downloaded sources takes about a minute. `/tmp` is cleared on reboot, so copy what you use.

You need `gltf-transform` (`npm i -g @gltf-transform/cli`) for models, `unzip` for ambientCG, Blender 5 for operators and vistas, and `ffmpeg` for materials and skies.

## Immediate Block Zero Terrain, Buildings & Horizon Upgrade Drop-In List

### Why the current exteriors look weak

These come from the map files on `origin/arcade/blockzero-core` and `origin/arcade/blockzero-mp-maps`:

- **Testsite** uses a clouds-only sky, `kloppenheim_06_puresky`, squeezed to 31 KB. There is no land in it at all.
- **Depot** uses `industrial_sunset_02`. Its horizon is a green wheat field, which does not suit a freight yard.
- **Skydeck** uses `sunset_jhbcentral` at 2048 px. The view is right, but at that width a 65° view gets only about 370 pixels across.
- **Fog hides anything far away.** With the game's `FogExp2`, testsite's density of 0.0048 leaves about 2.5% of an object's color at 400 m. Depot and skydeck use 0.0035, which leaves 14%. A mountain mesh added today would be nearly invisible.

### Do these first, in this order

| # | Change | Testsite (desert) | Depot (freight yard) | Skydeck (rooftops) |
|---|---|---|---|---|
| 1 | **Sky with a real horizon** | `sky_goegap` (rocky desert peaks all around) or `sky_kiara` (a mountain range) | `sky_riverside` (paved quay and skyline) or `sky_construction` (apartment blocks) | `sky_rooftops` (city and Table Mountain), or the current sky again at 4096 px or more |
| 2 | **Real mountain mesh** | `vista_sierra`, 1.1 MB | None: the city sky is enough | None |
| 3 | **Ground** | `sandy_gravel_02` as the base, `dry_ground_rocks` at the edges, `mud_cracked_dry_03` in patches | `asphalt_02`, `brushed_concrete` | `brushed_concrete` |
| 4 | **Cliffs at the map edge** | `cliff_ledge` (20 m wide), `cliff_wall` (10 m), `cliff_boulders`, `rock_ledge` | None | None |
| 5 | **Loose rocks** | `rock_blocks`, `rock_boulder`, `rock_outcrop` | None | None |
| 6 | **Building walls** | `beige_wall_001`, `red_brick_plaster_patch_02` | `corrugated_iron_02`, `factory_facade` pieces | `facade021a` to `facade025a` on distant towers |
| 7 | **Windows and doors** | `window_shutter`, `door_shutter` | `window_shutter_painted`, `door_shutter` | `apartments_facade` pieces |
| 8 | **Things on walls and roofs** | `ac_unit`, `wall_cables`, `power_box`, `security_light` | `duct_square`, `gutter`, `fire_escape`, `security_camera`, `flood_light` | `duct_round` (fans and roof vents), `duct_square`, `ac_unit` |
| 9 | **Street and yard** | `power_poles`, `chainlink_fence`, `sandbags` | `chainlink_fence`, `overhead_crane`, `street_lamp`, `manhole` | `street_seating` |
| 10 | **Plants** | `quiver_tree_tall`, `quiver_tree`, `desert_trees`, `shrub`, palms | `shrub` | None |

Steps 1 and 3 give the largest change for the least work. The `sky_goegap` picture above needs no mountain mesh.

### Settings that worked in the three.js check

- **Testsite's sky file is a strip, not a full panorama.** It covers 10.8° below the horizon up to straight overhead. Crop the full sky to match:
  `ffmpeg -i sky_goegap.webp -vf "crop=iw:ih*0.56:0:0" -c:v libwebp -quality 80 sky.webp`
- **Sky width.** 4096 px is slightly soft at a 65° view on a 1280 px screen. The original JPG is kept in `raw/polyhaven/<name>/`; use 8192 px there on high settings.
- **Light from the same sky.** Each `sky_*.hdr` is the 1K HDR of that sky. Point the shadow sun at its brightest pixel. In three.js's default panorama direction those are:

| Sky | Direction to the sun (x, y, z) |
|---|---|
| `sky_goegap` | 0.535, 0.726, 0.431 |
| `sky_drakensberg` | 0.674, 0.553, 0.490 |
| `sky_kiara` | 0.604, 0.583, 0.544 |
| `sky_riverside` | 0.759, 0.346, 0.552 |

- **Baked lighting.** Testsite's sun and bounce light are baked into a lightmap. Either turn the new sky so its sun matches the existing one, or bake again. Otherwise shadows will disagree with the sky.
- **Fog.** Give the vista its own density of about 0.0007, and take the fog color from the sky just above the horizon. Keep the map's stronger haze for nearby objects only.
- **Vista placement.** The mesh is a ring centered on the map: flat from 110 m, peaks out to 820 m. That fits the game's 900 m draw distance. Cover the inner part with your own ground out to about 200 m, because aerial photos are soft up close. Turn the ring to put the best ridge behind the main sightline. It should not cast shadows.
- **Cascaded shadows.** Call `csm.setupMaterial()` on every lit material, the vista included. An unpatched material is lit once per cascade and turns too bright. Set each light's `shadow.bias` to -0.0004 and `normalBias` to 0.06; with the defaults, the truck and sandbags showed a striped pattern.
- **Ambient occlusion.** A few dark specks appeared on the palest far slopes with N8AO, and moving the near plane from 0.05 to 0.1 did not clear them. Leave the vista out of the AO pass if you notice them.
- **Scans are one-sided shells.** `cliff_wall`, `cliff_ledge`, `cliff_boulders` and `rock_ledge` have no back. Sink the base 1 to 1.5 m into the ground and hide the back.
- **Kits hold many loose parts laid out in a row.** Pick pieces by node name. Do not place the whole file.

### What this costs

A testsite set of `sky_goegap`, `vista_sierra`, `sandy_gravel_02`, `cliff_ledge`, `cliff_wall`, `rock_blocks` and `quiver_tree_tall` adds about 6.2 MB of streamed art, plus 1.3 MB for the HDR. None of it goes into the offline HTML file.

On this machine's Intel integrated GPU, the scene in the picture above ran at 19 to 23 ms a frame at 1280x720 with three 2048 px shadow cascades, AO, SMAA and bloom. An empty ground, the sky and a vista took 11 to 15 ms. That is too slow for 60 fps on such a GPU, so offer a lower setting with 1024 px shadows and no AO.

### License note for the vistas

`vista_sierra` and `vista_panamint` are **US government public domain, not CC0, CC-BY or MIT**. The brief allowed only those three, so this is the one exception and it is easy to drop. If you want strict CC0, use `sky_kiara` or `sky_goegap` instead, which already show mountains.

Credit to ship: "Elevation courtesy of the U.S. Geological Survey, tiles by Mapzen; imagery: USDA, USGS The National Map: Orthoimagery." The text is also stored inside each GLB. The tool refuses places outside the contiguous US, where other licenses apply.

```sh
blender -b --python-exit-code 1 -P scripts/assets/vista.py -- --lat 36.60 --lon -118.10 --out vista.glb
```

I also tried Salt Lake City and Red Rock near Las Vegas. Salt Lake City looked like gravel heaps and Red Rock's ridges were small, so neither is in the pack.

## Operators and weapons for Block Zero

- **Operators:** `operator_assault`, `operator_recon` and `operator_support` are Microsoft Rocketbox people (MIT) with 12 motion clips: rifle idle, run, walk, fire and reload, grenade throw, crouch idle and walk, death, chest hit, pistol aim and pistol reload. Attach guns to the bone `Bip01 R Hand`.
- **Recolor the uniforms first.** They wear US Army camouflage with a flag patch.
- **First-person weapons with moving parts:** `fp_pistol`, `fp_smg`, `fp_shotgun` and `fp_sniper` have separate bolts, magazines, triggers and slides. Each has one long `allanims` clip that you must split into draw, fire and reload.
- **World weapons:** `service_pistol`, `bolt_rifle` and `shotgun_pump` have separate parts. `rifle_ar` does not have a named magazine or bolt.
- **Throwables and melee:** `flashbang`, `smoke_grenade`, `combat_knife`.

For scale, Block Zero's own `operator.glb` is 4.06 MB and `testsite/world.glb` is 3.1 MB.

## Starter pack models

| File | Source | Author | License | Source tris | Final tris | Draws | KiB |
|---|---|---|---|--:|--:|--:|--:|
| `ac_unit` | [polyhaven:exterior_aircon_unit](https://polyhaven.com/a/exterior_aircon_unit) | Monsta3D | CC0-1.0 | 18,986 | 8,060 | 4 | 1,353 |
| `ammo_box` | [polyhaven:ammo_box](https://polyhaven.com/a/ammo_box) | DanKit | CC0-1.0 | 4,382 | 4,382 | 5 | 102 |
| `apartments_facade` | [polyhaven:modular_urban_apartments_facade](https://polyhaven.com/a/modular_urban_apartments_facade) | James Ray Cock | CC0-1.0 | 270,045 | 145,292 | 193 | 2,617 |
| `armored_van` | [objaverse:26e809cc…](https://sketchfab.com/3d-models/md-84-armored-low-poly-model-26e809cce40e4359a3199649f12ef295) | Daniel Zhabotinsky | CC-BY-4.0 | 20,360 | 20,360 | 43 | 1,055 |
| `barrel` | [polyhaven:Barrel_01](https://polyhaven.com/a/Barrel_01) | Jorge Camacho | CC0-1.0 | 2,682 | 2,682 | 1 | 427 |
| `barriers_cones` | [objaverse:23c4dfca…](https://sketchfab.com/3d-models/barrier-traffic-cone-pack-23c4dfca76a24bf0b21894847867af2a) | Sabri Ayeş | CC-BY-4.0 | 9,608 | 9,608 | 17 | 3,698 |
| `bolt_rifle` | [polyhaven:bolt_action_rifle_7_62](https://polyhaven.com/a/bolt_action_rifle_7_62) | Mateusz Sadek | CC0-1.0 | 19,985 | 19,985 | 8 | 1,336 |
| `burned_cars` | [objaverse:701066df…](https://sketchfab.com/3d-models/burned-out-cars-701066df6b914fd08318524c7ccd96a7) | Renafox | CC-BY-4.0 | 3,451 | 3,451 | 2 | 1,365 |
| `cargo_truck` | [objaverse:e86a62f4…](https://sketchfab.com/3d-models/kamaz-5330-e86a62f4b8c84e03b2c6e32c51474bc7) | Brout | CC-BY-4.0 | 19,620 | 19,620 | 5 | 789 |
| `chainlink_fence` | [polyhaven:modular_chainlink_fence](https://polyhaven.com/a/modular_chainlink_fence) | James Ray Cock, Amal Kumar | CC0-1.0 | 89,232 | 36,676 | 26 | 1,179 |
| `civil_vehicles` | [objaverse:8ff2a13f…](https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465) | Comrade1280 | CC-BY-4.0 | 92,707 | 92,707 | 43 | 2,890 |
| `cliff_boulders` | [polyhaven:namaqualand_cliff_01](https://polyhaven.com/a/namaqualand_cliff_01) | Jenelle van Heerden, Rico Cilliers | CC0-1.0 | 94,369 | 14,153 | 1 | 520 |
| `cliff_ledge` | [polyhaven:namaqualand_cliff_02](https://polyhaven.com/a/namaqualand_cliff_02) | Dario Barresi, Rico Cilliers | CC0-1.0 | 194,080 | 19,397 | 1 | 695 |
| `cliff_wall` | [polyhaven:mountainside](https://polyhaven.com/a/mountainside) | Dario Barresi, Rico Cilliers | CC0-1.0 | 153,472 | 18,778 | 1 | 857 |
| `combat_knife` | [objaverse:5969d342…](https://sketchfab.com/3d-models/combat-knife-5969d3423b6d42428d2f396441d99243) | Aver1 | CC-BY-4.0 | 12,420 | 6,652 | 3 | 357 |
| `concrete_barrier` | [polyhaven:concrete_road_barrier_02](https://polyhaven.com/a/concrete_road_barrier_02) | Amal Kumar | CC0-1.0 | 23,822 | 3,622 | 1 | 473 |
| `container_open` | [objaverse:772f4be3…](https://sketchfab.com/3d-models/classic-shipping-container-freegameready-772f4be391a245f699c54e6cf157c58d) | Sebastian Webster | CC-BY-4.0 | 17,077 | 6,824 | 1 | 550 |
| `container_rusted` | [objaverse:2b787d1a…](https://sketchfab.com/3d-models/freight-shipping-container-rusted-2b787d1a02174d0bbca9eac34eb3a486) | Sousinho | CC-BY-4.0 | 11,098 | 6,745 | 9 | 896 |
| `covered_car` | [polyhaven:covered_car](https://polyhaven.com/a/covered_car) | MP | CC0-1.0 | 12,592 | 9,410 | 5 | 370 |
| `desert_trees` | [polyhaven:searsia_lucida](https://polyhaven.com/a/searsia_lucida) | James Ray Cock, Jenelle van Heerden | CC0-1.0 | 377,192 | 116,598 | 21 | 2,641 |
| `door_shutter` | [polyhaven:rollershutter_door](https://polyhaven.com/a/rollershutter_door) | MP | CC0-1.0 | 1,104 | 1,104 | 2 | 301 |
| `duct_round` | [polyhaven:modular_airduct_circular_01](https://polyhaven.com/a/modular_airduct_circular_01) | Riley Queen | CC0-1.0 | 14,280 | 10,756 | 16 | 304 |
| `duct_square` | [polyhaven:modular_airduct_rectangular_01](https://polyhaven.com/a/modular_airduct_rectangular_01) | James Ray Cock | CC0-1.0 | 45,090 | 18,343 | 25 | 770 |
| `factory_facade` | [polyhaven:modular_factory_facade](https://polyhaven.com/a/modular_factory_facade) | James Ray Cock | CC0-1.0 | 175,014 | 175,014 | 263 | 3,935 |
| `fire_escape` | [polyhaven:modular_fire_escape](https://polyhaven.com/a/modular_fire_escape) | Juniix | CC0-1.0 | 11,322 | 11,322 | 7 | 729 |
| `flashbang` | [objaverse:2799b0b8…](https://sketchfab.com/3d-models/flashbang-grenade-2799b0b859c74db6ae8752fdc6bb4c04) | Nikolay Kudrin | CC-BY-4.0 | 8,289 | 6,655 | 8 | 361 |
| `flood_light` | [polyhaven:flood_lights](https://polyhaven.com/a/flood_lights) | James Ray Cock | CC0-1.0 | 76,868 | 49,413 | 75 | 1,019 |
| `forklift` | [objaverse:060f3f8b…](https://sketchfab.com/3d-models/forklift-truck-060f3f8bc7de4e6ca2f348d414702e9d) | louis-muir | CC-BY-4.0 | 9,627 | 9,627 | 3 | 690 |
| `fp_pistol` | [objaverse:b7c78c53…](https://sketchfab.com/3d-models/heavy-pistol-animated-b7c78c533ced40cd986c44594b778ed6) | DJMaesen | CC-BY-4.0 | 19,903 | 19,903 | 9 | 923 |
| `fp_shotgun` | [objaverse:226237e0…](https://sketchfab.com/3d-models/shotgun-animated-226237e0f49c4f69a9fc5a78df6a236c) | DJMaesen | CC-BY-4.0 | 22,556 | 22,556 | 6 | 924 |
| `fp_smg` | [objaverse:e77e2cd8…](https://sketchfab.com/3d-models/fps-smg9-animated-e77e2cd81dc048b998fd4652da644eb0) | DJMaesen | CC-BY-4.0 | 22,168 | 22,168 | 10 | 862 |
| `fp_sniper` | [objaverse:b48999a2…](https://sketchfab.com/3d-models/sniper-animated-b48999a250b2433da59f705c371a49b2) | DJMaesen | CC-BY-4.0 | 24,838 | 24,838 | 11 | 930 |
| `generator` | [polyhaven:portable_generator](https://polyhaven.com/a/portable_generator) | James Ray Cock | CC0-1.0 | 26,419 | 13,856 | 5 | 626 |
| `gutter` | [polyhaven:modular_metal_gutter](https://polyhaven.com/a/modular_metal_gutter) | Maxim Domnin | CC0-1.0 | 16,490 | 10,123 | 12 | 354 |
| `iron_gate` | [polyhaven:large_iron_gate](https://polyhaven.com/a/large_iron_gate) | Josh Dean | CC0-1.0 | 38,140 | 15,252 | 4 | 482 |
| `jerrycan` | [polyhaven:metal_jerrycan_green](https://polyhaven.com/a/metal_jerrycan_green) | Ulan Cabanilla | CC0-1.0 | 9,636 | 4,682 | 5 | 191 |
| `manhole` | [polyhaven:water_manhole_cover](https://polyhaven.com/a/water_manhole_cover) | Raunox | CC0-1.0 | 6,301 | 3,341 | 2 | 404 |
| `military_crate` | [polyhaven:old_military_crate](https://polyhaven.com/a/old_military_crate) | Jack Mavar | CC0-1.0 | 20,952 | 8,940 | 10 | 331 |
| `military_wagon` | [objaverse:d3a85af5…](https://sketchfab.com/3d-models/military-truck-d3a85af5faef4fddb217b3fce073614c) | Raphael Escamilla | CC-BY-4.0 | 67,180 | 34,588 | 60 | 1,322 |
| `operator_assault` | [rocketbox:Military_Male_01](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Professions/Military_Male_01/Export/Military_Male_01.fbx) | Microsoft | MIT | 15,387 | 15,387 | 5 | 2,132 |
| `operator_recon` | [rocketbox:Military_Male_04](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Professions/Military_Male_04/Export/Military_Male_04.fbx) | Microsoft | MIT | 14,907 | 14,907 | 4 | 1,933 |
| `operator_support` | [rocketbox:Military_Female_01](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/Assets/Avatars/Professions/Military_Female_01/Export/Military_Female_01.fbx) | Microsoft | MIT | 13,015 | 13,015 | 4 | 1,919 |
| `overhead_crane` | [polyhaven:overhead_crane](https://polyhaven.com/a/overhead_crane) | Timothy3D | CC0-1.0 | 89,964 | 28,689 | 5 | 1,147 |
| `palm_coconut` | [objaverse:26e787f2…](https://sketchfab.com/3d-models/coconut-palm-26e787f2ff2e4c0fb004c3b0210805a3) | evolveduk | CC-BY-4.0 | 11,997 | 11,997 | 5 | 1,725 |
| `palm_curly` | [objaverse:00f2b57d…](https://sketchfab.com/3d-models/curly-palm-00f2b57dd0e844edbeb116034fa471ec) | evolveduk | CC-BY-4.0 | 5,324 | 5,324 | 4 | 758 |
| `palm_date` | [objaverse:d76f0654…](https://sketchfab.com/3d-models/arabic-palmtree-d76f0654b92d4cf994b528555525219b) | gelmi.com.br | CC-BY-4.0 | 1,812 | 1,812 | 2 | 678 |
| `passenger_cars` | [objaverse:20f9af9b…](https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5) | Comrade1280 | CC-BY-4.0 | 69,312 | 69,312 | 75 | 1,813 |
| `pipes` | [polyhaven:modular_industrial_pipes_01](https://polyhaven.com/a/modular_industrial_pipes_01) | Jorge Camacho | CC0-1.0 | 12,340 | 9,500 | 8 | 739 |
| `power_box` | [polyhaven:power_box_01](https://polyhaven.com/a/power_box_01) | Rico Cilliers, Yann Kervran | CC0-1.0 | 21,272 | 6,404 | 2 | 337 |
| `power_poles` | [polyhaven:modular_electricity_poles](https://polyhaven.com/a/modular_electricity_poles) | James Ray Cock | CC0-1.0 | 200,610 | 145,602 | 103 | 2,077 |
| `quiver_tree` | [polyhaven:quiver_tree_02](https://polyhaven.com/a/quiver_tree_02) | Dario Barresi, Rico Cilliers | CC0-1.0 | 82,074 | 16,413 | 1 | 641 |
| `quiver_tree_tall` | [polyhaven:quiver_tree_01](https://polyhaven.com/a/quiver_tree_01) | James Ray Cock, Dario Barresi, Rico Cilliers | CC0-1.0 | 150,124 | 18,003 | 2 | 966 |
| `rifle_ar` | [objaverse:429b6ef8…](https://sketchfab.com/3d-models/slr-ar-15-429b6ef8516b46dca8992e78c4bf7a55) | AlexFinsher | CC-BY-4.0 | 41,573 | 25,280 | 4 | 1,317 |
| `rifle_bullpup` | [objaverse:3a5f98f7…](https://sketchfab.com/3d-models/smg-m32-3a5f98f75e804e5888379cbe640cc883) | Frostoise | CC-BY-4.0 | 4,399 | 4,399 | 3 | 447 |
| `rock_blocks` | [polyhaven:namaqualand_boulder_02](https://polyhaven.com/a/namaqualand_boulder_02) | Greg Zaal, Rico Cilliers | CC0-1.0 | 97,964 | 13,278 | 1 | 727 |
| `rock_boulder` | [polyhaven:namaqualand_boulder_04](https://polyhaven.com/a/namaqualand_boulder_04) | Jenelle van Heerden | CC0-1.0 | 59,066 | 22,860 | 1 | 660 |
| `rock_ledge` | [polyhaven:rock_face_01](https://polyhaven.com/a/rock_face_01) | Dario Barresi | CC0-1.0 | 20,174 | 10,086 | 1 | 616 |
| `rock_outcrop` | [polyhaven:boulder_01](https://polyhaven.com/a/boulder_01) | Rico Cilliers | CC0-1.0 | 66,122 | 57,464 | 1 | 1,509 |
| `sandbags` | [objaverse:8cda4370…](https://sketchfab.com/3d-models/sandbags-8cda4370170746d393aa311a7c080c50) | Evan | CC-BY-4.0 | 5,824 | 5,824 | 1 | 546 |
| `security_camera` | [polyhaven:security_camera_01](https://polyhaven.com/a/security_camera_01) | Alexander Otterbeck, Yann Kervran | CC0-1.0 | 13,571 | 4,071 | 2 | 228 |
| `security_light` | [polyhaven:security_light](https://polyhaven.com/a/security_light) | Maximilian Schuster | CC0-1.0 | 4,668 | 4,668 | 3 | 466 |
| `service_pistol` | [polyhaven:service_pistol](https://polyhaven.com/a/service_pistol) | Mateusz Sadek | CC0-1.0 | 27,548 | 27,548 | 11 | 687 |
| `shotgun_pump` | [objaverse:567b79c2…](https://sketchfab.com/3d-models/shotgun-mr-133-animated-567b79c2367e4b0d8090a1bafd7cafcc) | VITALIY MARUSEV | CC-BY-4.0 | 21,864 | 21,864 | 5 | 571 |
| `shrub` | [polyhaven:shrub_04](https://polyhaven.com/a/shrub_04) | Rico Cilliers | CC0-1.0 | 27,327 | 8,108 | 1 | 267 |
| `smoke_grenade` | [objaverse:46343925…](https://sketchfab.com/3d-models/m18-smoke-grenade-46343925ad0e47cf927e66da7953c372) | Vanillatography | CC-BY-4.0 | 5,112 | 5,112 | 3 | 357 |
| `street_lamp` | [polyhaven:street_lamp_01](https://polyhaven.com/a/street_lamp_01) | Josh Dean | CC0-1.0 | 30,610 | 10,856 | 3 | 265 |
| `street_seating` | [polyhaven:modular_street_seating](https://polyhaven.com/a/modular_street_seating) | Stuart Attenborrow | CC0-1.0 | 25,156 | 15,403 | 16 | 1,012 |
| `tyre` | [polyhaven:old_tyre](https://polyhaven.com/a/old_tyre) | MP | CC0-1.0 | 2,880 | 2,880 | 1 | 131 |
| `utility_box` | [polyhaven:utility_box_02](https://polyhaven.com/a/utility_box_02) | James Ray Cock | CC0-1.0 | 6,268 | 3,760 | 1 | 119 |
| `wall_cables` | [polyhaven:modular_electric_cables](https://polyhaven.com/a/modular_electric_cables) | Kuutti Siitonen | CC0-1.0 | 42,078 | 32,736 | 49 | 1,109 |
| `wall_lamp` | [polyhaven:street_lamp_02](https://polyhaven.com/a/street_lamp_02) | Josh Dean | CC0-1.0 | 20,338 | 8,268 | 3 | 264 |
| `weapon_crate` | [polyhaven:wooden_military_crate](https://polyhaven.com/a/wooden_military_crate) | Prabhjinder Singh | CC0-1.0 | 22,986 | 6,893 | 3 | 471 |
| `window_shutter` | [polyhaven:rollershutter_window_01](https://polyhaven.com/a/rollershutter_window_01) | MP | CC0-1.0 | 1,104 | 1,104 | 2 | 283 |
| `window_shutter_painted` | [polyhaven:rollershutter_window_02](https://polyhaven.com/a/rollershutter_window_02) | MP | CC0-1.0 | 1,120 | 1,120 | 2 | 238 |

Notes:

- `factory_facade` and `apartments_facade` are piece kits. Loading one whole costs up to 263 draw calls.
- `desert_trees`, `power_poles` and `passenger_cars` hold several separate objects each.
- CC-BY work needs its credit in `THIRD_PARTY.md`. Ready-made rows are in [CREDITS.md](../assets-catalog/CREDITS.md), and file hashes are in [starter-manifest.json](../assets-catalog/starter-manifest.json).

## Materials and skies

All are CC0. Files are `tex/<set>_<map>.webp` at 1K. `arm` packs occlusion, roughness and metal into red, green and blue. `glow` is the lit-window map on the facades.

| Set | Source | Maps | KiB at 1K |
|---|---|---|--:|
| `aerial_ground_rock` | [polyhaven:aerial_ground_rock](https://polyhaven.com/a/aerial_ground_rock) | color, normal, rough | 596 |
| `asphalt_02` | [polyhaven:asphalt_02](https://polyhaven.com/a/asphalt_02) | color, normal, rough | 1,141 |
| `beige_wall_001` | [polyhaven:beige_wall_001](https://polyhaven.com/a/beige_wall_001) | color, normal, rough | 228 |
| `brushed_concrete` | [polyhaven:brushed_concrete](https://polyhaven.com/a/brushed_concrete) | color, normal, rough | 697 |
| `cliff_side` | [polyhaven:cliff_side](https://polyhaven.com/a/cliff_side) | color, normal, arm | 584 |
| `corrugated_iron_02` | [polyhaven:corrugated_iron_02](https://polyhaven.com/a/corrugated_iron_02) | color, normal, arm | 267 |
| `dry_ground_rocks` | [polyhaven:dry_ground_rocks](https://polyhaven.com/a/dry_ground_rocks) | color, normal, rough | 1,053 |
| `facade021a` | [ambientcg:Facade021A](https://ambientcg.com/a/Facade021A) | color, normal, rough, metal, glow | 272 |
| `facade022a` | [ambientcg:Facade022A](https://ambientcg.com/a/Facade022A) | color, normal, rough, metal, glow | 413 |
| `facade023a` | [ambientcg:Facade023A](https://ambientcg.com/a/Facade023A) | color, normal, rough, metal, glow | 243 |
| `facade024a` | [ambientcg:Facade024A](https://ambientcg.com/a/Facade024A) | color, normal, rough, metal, glow | 145 |
| `facade025a` | [ambientcg:Facade025A](https://ambientcg.com/a/Facade025A) | color, normal, rough, metal, glow | 285 |
| `gravelly_sand` | [polyhaven:gravelly_sand](https://polyhaven.com/a/gravelly_sand) | color, normal, arm | 1,034 |
| `ground093c` | [ambientcg:Ground093C](https://ambientcg.com/a/Ground093C) | color, normal, rough | 193 |
| `marble_cliff_03` | [polyhaven:marble_cliff_03](https://polyhaven.com/a/marble_cliff_03) | color, normal, arm | 621 |
| `mud_cracked_dry_03` | [polyhaven:mud_cracked_dry_03](https://polyhaven.com/a/mud_cracked_dry_03) | color, normal, rough | 819 |
| `red_brick_plaster_patch_02` | [polyhaven:red_brick_plaster_patch_02](https://polyhaven.com/a/red_brick_plaster_patch_02) | color, normal, rough | 638 |
| `rock058` | [ambientcg:Rock058](https://ambientcg.com/a/Rock058) | color, normal, rough | 714 |
| `rock063` | [ambientcg:Rock063](https://ambientcg.com/a/Rock063) | color, normal, rough | 391 |
| `rock_face` | [polyhaven:rock_face](https://polyhaven.com/a/rock_face) | color, normal, arm | 581 |
| `rock_face_03` | [polyhaven:rock_face_03](https://polyhaven.com/a/rock_face_03) | color, normal, arm | 782 |
| `rocks_ground_01` | [polyhaven:rocks_ground_01](https://polyhaven.com/a/rocks_ground_01) | color, normal, rough | 1,084 |
| `rusty_metal_02` | [polyhaven:rusty_metal_02](https://polyhaven.com/a/rusty_metal_02) | color, normal, rough | 323 |
| `sandstone_cracks` | [polyhaven:sandstone_cracks](https://polyhaven.com/a/sandstone_cracks) | color, normal, rough | 921 |
| `sandy_gravel_02` | [polyhaven:sandy_gravel_02](https://polyhaven.com/a/sandy_gravel_02) | color, normal, arm | 891 |

| Sky | Source | Picture KiB (4096x2048) | HDR KiB (1K) |
|---|---|--:|--:|
| `sky_goegap` | [goegap](https://polyhaven.com/a/goegap) | 965 | 1,329 |
| `sky_kiara` | [kiara_4_mid-morning](https://polyhaven.com/a/kiara_4_mid-morning) | 1,019 | 1,452 |
| `sky_drakensberg` | [drakensberg_solitary_mountain](https://polyhaven.com/a/drakensberg_solitary_mountain) | 1,393 | 1,438 |
| `sky_goegap_road` | [goegap_road](https://polyhaven.com/a/goegap_road) | 1,900 | 1,550 |
| `sky_riverside` | [shanghai_riverside](https://polyhaven.com/a/shanghai_riverside) | 754 | 1,558 |
| `sky_construction` | [construction_yard](https://polyhaven.com/a/construction_yard) | 976 | 1,634 |
| `sky_rooftops` | [homecoming_center_rooftop](https://polyhaven.com/a/homecoming_center_rooftop) | 871 | 1,425 |

Also viewed and usable: `fouriesburg_mountain_midday`, `valley_of_desolation`, `klippad_sunrise_2`, `table_mountain_1`, `golden_gate_hills` (green), `portland_landing_pad` (office towers).

Decals: ambientCG has `AsphaltDamageSet001`, 72 road-line sets, 43 leak sets and `ManholeCover` sets. It has no bullet holes, so draw those yourselves.

## Sources

| Source | License | Automatic download | Best for |
|---|---|---|---|
| [Poly Haven](https://polyhaven.com) | CC0 | Yes, open API with checksums | Rock scans, building kits, materials, skies |
| [ambientCG](https://ambientcg.com) | CC0 | Yes, open API | Facades, ground, decals |
| [Sketchfab](https://sketchfab.com) | Per model | **Needs a free account and API token.** Without one the download address answers 401 | Vehicles, weapons |
| [Objaverse on Hugging Face](https://huggingface.co/datasets/allenai/objaverse) | Per model | Yes, a public dataset of Sketchfab models | The same models, with no login |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | MIT | Yes | Realistic rigged people |
| [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) | CC0 art | Yes | Rifle and pistol motion clips |
| [OpenGameArt](https://opengameart.org) | Per item | Yes | Sound, and the Quaternius animation library |
| [USGS National Map](https://www.usgs.gov/programs/national-geospatial-program/national-map) | US public domain | Yes | Real mountains |

The tool reads each Sketchfab model's current license before it takes the Objaverse copy, and refuses anything that is not CC0, CC-BY or MIT. It never works around a login. To use Sketchfab directly, a person must create a token in their Sketchfab account settings.

**Left out:**

- `fdf39ca8…` "destroyed Bus 01" and `5d19c751…` military truck: their material and texture names look taken from a commercial game.
- `9e82fabf…` S.W.A.T. operator: assembled from other people's parts.
- Sonniss GDC sound bundles: free to use, but under their own license.
- Quaternius characters on itch.io: the download needs a person at the page.
- Large Poly Haven trees such as `pine_tree_01` and `tree_small_02`: 4 to 17 million triangles each. They need billboards or a heavy rebuild first.

### Sound (CC0, from OpenGameArt)

| Item | Use |
|---|---|
| [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) | 56 recordings, 96 kHz, 22 gun folders. 194 MB as a 7z archive |
| [gunshots](https://opengameart.org/content/gunshots) | Four ready WAVs |
| [gun-reload-sounds](https://opengameart.org/content/gun-reload-sounds), [handgun-reload-sound-effect](https://opengameart.org/content/handgun-reload-sound-effect), [shotgun-reload-sound-effects](https://opengameart.org/content/shotgun-reload-sound-effects) | Reloads |
| [different-steps-on-wood-stone-leaves-gravel-and-mud](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) | Footsteps |
| [100-cc0-sfx](https://opengameart.org/content/100-cc0-sfx) | Explosion, hits and metal |

I did not find CC0 recordings of bullet whizzes, ricochets or flashbang ringing. Synthesize those. The firearm library was too large for the fetch tool's time limit, so download it with `curl`.

## Engine packages

Sizes are minified, with three.js left out. The game stays on three.js 0.187.0: `postprocessing` 6.39.6 does not accept 0.188.

| Package | License | KiB (gzip) | Advice |
|---|---|--:|---|
| `three-mesh-bvh` 0.10.1 | MIT | 75 (20) | **Adopt now.** Bullet rays against 500,000 triangles fell from 12.3 ms to 0.003 ms |
| `three/addons/csm/CSM.js` | MIT | 21 (5) | **Adopt now**, instead of `three-csm`. Same technique, kept up to date with three.js |
| `n8ao` 2.1.2 + `postprocessing` 6.39.6 | CC0 + Zlib | 378 (177) | **Adopt now, high settings only.** Load it on demand |
| three.js's own bloom, SMAA, GTAO and output passes | MIT | 119 (50) | The smaller choice if size matters more than AO quality |
| `yuka` 0.7.8 | MIT | 92 (21) | **Adopt if bots need steering.** Plain JavaScript, last release 2022 |
| `three-pathfinding` 1.3.0 | MIT | 11 (4) | **Adopt for paths** on a ready-made navmesh |
| `three-csm` 4.2.1 | MIT | 21 (5) | Skip. Last release December 2023 |
| `recast-navigation` 0.44.0 | MIT | 790 (222) | **Next wave.** Bake navmeshes at build time; do not ship it |
| `@dimforge/rapier3d-compat` 0.21.0 | Apache-2.0 | 4,272 (1,606) | **Next wave, online only** |

**Effect on the offline file.** `scripts/standalone.mjs` rejects a game over 2,500,000 bytes, and today's games use 0.94 to 1.23 MB of script and style.

- The "adopt now" packages fit: about 0.49 MB for BVH, CSM and N8AO together.
- Rapier alone is over the limit.
- **Rapier and Recast cannot run in an offline file at all.** They are WebAssembly, and Chrome blocked it under the offline page's security policy. Allowing it means adding `'wasm-unsafe-eval'` to the policy in `src/game-file.js`, which is a security decision for the team.

**Texture format.** Use WebP. KTX2 saves graphics memory but made downloads much larger: an operator went from 2,132 to 5,813 KiB. The Worker's art route also does not serve `.ktx2`, `.ogg` or `.wasm`.

## From prompt to game

1. **Write the shot list.** Name the place, time of day, three landmarks and what the player sees at each sightline. Pick the sky first, because it sets the sun, fog color and palette.
2. **Search.** `node scripts/assets/catalog-search.mjs search "concrete barrier" --max-tris 60000`
3. **Fetch.** `… fetch polyhaven:concrete_road_barrier_02`. This checks the license and records the author and file hashes.
4. **Look at it before using it.** Render it with `scripts/assets/contact-sheet.py`. A good name often hides a poor model.
5. **Optimize.** `node scripts/assets/optimize-glb.mjs in.glb out.glb --ratio 0.3`. It keeps moving parts separate and warns about names that look taken from a game.
6. **Rig people.** `scripts/assets/rig-character.py` puts Mesh2Motion clips on a Rocketbox person.
7. **Block out with real parts.** Use one scale: a person is 1.8 m, a door about 2.1 m. Never leave plain boxes where a kit piece exists.
8. **Open it in three.js, not only Blender.** One palm looked right in Blender and lost its textures in three.js. The optimizer now fixes that case.
9. **Add it to `starter-pack.json`**, copy its row from CREDITS.md into `THIRD_PARTY.md`, and run `npm test`.

Budgets that worked here: operators up to 16,000 triangles and 2.2 MB, first-person weapons up to 25,000 and 1 MB, props up to 10,000 and 0.7 MB, cliffs up to 20,000 and 0.9 MB.

## What was not checked

- Nothing here has been placed in Block Zero itself. That work was out of bounds for this branch.
- Speed was measured on one Intel laptop GPU in Chrome. No phone, Safari or Firefox test was done.
- License checks rely on what each author states on the source page.
- Existing repo note: `THIRD_PARTY.md` says Ironveil ships Mixamo-based models. Mixamo is not an open license, so check that separately.
