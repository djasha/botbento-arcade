# Block Zero · Wave 8A browser audit

Tested on Ubuntu in Chromium 161.0.8219.4 with WebGL 2 and the ANGLE SwiftShader CPU renderer. The browser ran with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`. The renderer string identified SwiftShader in each run.

[1920 × 1080](1920x1080/) · [390 × 844 touch](390x844/) · [1440 × 900](1440x900/)

## What passed

- The 84 game states sampled at each viewport returned WebGL `NO_ERROR` and the document width matched the viewport in each state. No shader warnings, console errors, uncaught exceptions or HTTP errors appeared during these runs.
- The medium preset used native resolution, bloom and no anti-aliasing. A second pass used high quality, shadows and bloom with MSAA on the phone viewport and SMAA on desktop. The 390px checks used Chromium touch emulation at device scale 1. These captures do not measure frame rate on physical phones.
- Gunsmith and the first-person BX-14 showed all eight finishes. The four additional reward finishes were Neon Glitch, Arctic Frost, Obsidian Damascus and Golden Olive. The local profile included their unlocks. All five loadout slots were selected, one was renamed, and all five Settings tabs opened on the same row.
- Zara, Kade, Nyx, Riot, Tariq and Valk were inspected in Studio, Neo Rebirth Resurgence and Neon Quay team deathmatch. Wheel and touch scrolling moved the roster independently of the tab bar and action button. No missing limbs, black materials or shader compilation failures appeared in the inspected poses.
- The local match ran with scripted player positions and simulation steps for repeatable views. Actual firing, throws, ballistics, collisions and damage produced GL-40, frag, flash, smoke and hit-zone captures. Resting grenades were positioned near the player, with enemy ownership for the danger warning. The two reward examples used the HUD event API. The B key and touch button both opened quick loadout.
- The Server Browser used empty and populated local directory responses, including local ping replies. Each squad filter returned all 11 map names before map filtering. No public rooms were joined. The rotation and setup checks also ran with the two shared rules modules from Wave 8B (`36fac06`) served directly in the browser. That cap policy is external to the Wave 8A base (`9b3cbbf`).

## Fixes and regression checks

| Area | Recheck |
| --- | --- |
| Lobby and account | The operator action fits beside or below the name, the mobile operator clears the wordmark, and the account button stays legible on hover. |
| Gunsmith | All five slots fit the quick picker and mobile bar. Rename uses the full row on narrow screens. Graphics through Account fit on one line. |
| Operator Studio | Changing selection preserves roster scroll. Full body leaves the boots above the framing controls. Face zoom clears when going back to the lobby. |
| First person | The portrait hip camera and throwing hand keep the weapon and fuse on screen. Aiming down sights stays centered. |
| HUD | The mobile health, equipment, ammunition and quick-loadout controls have separate space. Names stay inside the viewport and the kill feed fits the default bot names. |
| Shaders | The studio backdrop, sight, muzzle flash, smoke, blast rings and decals now use ascending smoothstep bounds. Unused particle and trail instances exit before division by zero. These were portability hazards found by source review. |
| Create Server | The visibility choice fits at 390px. With Wave 8B limits, changing Neo Rebirth to Test Site clamps 100 to 48 and preserves Duo and voice off. Returning to Neo Rebirth restores the maximum of 100 while retaining the selected 48. |
| Rotation | With Wave 8B limits, a leader switching to Test Site keeps Resurgence at 40 and 48 seats. At 49 and 100 seats the picker falls back to Battle Royale. |
| Build | The network session reuses the already imported protocol module, removing the redundant dynamic import warning. |

## Key art

The [full cover](../../../public/covers/blockzero.webp) is 1920 × 1200. The [compact card](../../../public/covers/compact/blockzero.webp) is 480 × 300 and 29,502 bytes. The [poster](../../../public/blockzero/poster.webp) is 1280 × 800 with the logo inset for the Arcade spotlight crop. They use game renders of Zara, Crimson and Fang, the Neo Rebirth skyline and animated Palestinian flag, and the in-game vector wordmark. The operators and skyline were lit and composited separately. The lower left is reserved for the Arcade title and actions.

## Selected captures

The 88 WebPs preserve the original browser viewport dimensions.

| State | 1920 × 1080 | 390 × 844 | 1440 × 900 |
| --- | --- | --- | --- |
| Arcade spotlight | [View](1920x1080/arcade.webp) | [View](390x844/arcade.webp) | — |
| Cover in browser | [View](1920x1080/key-art.webp) | [View](390x844/key-art.webp) | — |
| Lobby | [View](1920x1080/lobby.webp) | [View](390x844/lobby.webp) | [View](1440x900/lobby.webp) |
| Guns and five named slots | [View](1920x1080/guns.webp) | [View](390x844/guns.webp) | — |
| Parts and optic choices | [View](1920x1080/parts.webp) | [View](390x844/parts.webp) | — |
| Cyber Pulse | [View](1920x1080/cyber_pulse.webp) | [View](390x844/cyber_pulse.webp) | [View](1440x900/cyber_pulse.webp) |
| Crimson Circuit | [View](1920x1080/crimson_circuit.webp) | [View](390x844/crimson_circuit.webp) | — |
| Midnight Tatreez | [View](1920x1080/midnight_tatreez.webp) | [View](390x844/midnight_tatreez.webp) | — |
| Chrome Carbon | [View](1920x1080/chrome_carbon.webp) | [View](390x844/chrome_carbon.webp) | — |
| Zara in Operator Studio | [View](1920x1080/zara.webp) | [View](390x844/zara.webp) | [View](1440x900/zara.webp) |
| Valk in full-body view | [View](1920x1080/full-body.webp) | [View](390x844/full-body.webp) | — |
| Valkyrie GL-40 | [View](1920x1080/gl40.webp) | [View](390x844/gl40.webp) | — |
| GL-40 with Cyber Pulse | [View](1920x1080/gl40-cyber.webp) | [View](390x844/gl40-cyber.webp) | — |
| Settings tabs | [View](1920x1080/settings.webp) | [View](390x844/settings.webp) | [View](1440x900/settings.webp) |
| Server Browser with local room data | [View](1920x1080/directory.webp) | [View](390x844/directory.webp) | [View](1440x900/directory.webp) |
| Resurgence and squad size | [View](1920x1080/setup.webp) | [View](390x844/setup.webp) | — |
| All 11 maps | [View](1920x1080/maps.webp) | [View](390x844/maps.webp) | — |
| Zara on Neo Rebirth | [View](1920x1080/neorebirth-zara.webp) | [View](390x844/neorebirth-zara.webp) | — |
| Tariq on Neon Quay | [View](1920x1080/neonquay-tariq.webp) | [View](390x844/neonquay-tariq.webp) | — |
| Resurgence with shadows and bloom | [View](1920x1080/high-resurgence.webp) | [View](390x844/high-resurgence.webp) | [View](1440x900/high-resurgence.webp) |
| Spawn quick loadout | [View](1920x1080/quick-loadout.webp) | [View](390x844/quick-loadout.webp) | [View](1440x900/quick-loadout.webp) |
| Cyber Pulse in first person | [View](1920x1080/pov-cyber_pulse.webp) | [View](390x844/pov-cyber_pulse.webp) | — |
| Crimson Circuit in first person | [View](1920x1080/pov-crimson_circuit.webp) | [View](390x844/pov-crimson_circuit.webp) | — |
| Midnight Tatreez in first person | [View](1920x1080/pov-midnight_tatreez.webp) | [View](390x844/pov-midnight_tatreez.webp) | — |
| Chrome Carbon in first person | [View](1920x1080/pov-chrome_carbon.webp) | [View](390x844/pov-chrome_carbon.webp) | — |
| GL-40 firing | [View](1920x1080/gl40-fire.webp) | [View](390x844/gl40-fire.webp) | — |
| Cyber Pulse GL-40 firing | [View](1920x1080/high-gl40.webp) | [View](390x844/high-gl40.webp) | — |
| GL-40 impact | [View](1920x1080/gl40-impact.webp) | [View](390x844/gl40-impact.webp) | — |
| Frag in hand | [View](1920x1080/frag-hand.webp) | [View](390x844/frag-hand.webp) | — |
| Grenade danger indicator | [View](1920x1080/frag-fuse.webp) | [View](390x844/frag-fuse.webp) | — |
| Shockwave, damage arc and kill feed | [View](1920x1080/frag-impact.webp) | [View](390x844/frag-impact.webp) | [View](1440x900/frag-impact.webp) |
| Flash grenade trail | [View](1920x1080/flash-throw.webp) | [View](390x844/flash-throw.webp) | — |
| Smoke plume | [View](1920x1080/smoke-impact.webp) | [View](390x844/smoke-impact.webp) | — |
| Lower body hit | [View](1920x1080/hit-lower.webp) | [View](390x844/hit-lower.webp) | — |
| Upper body hit | [View](1920x1080/hit-upper.webp) | [View](390x844/hit-upper.webp) | — |
| Headshot | [View](1920x1080/hit-head.webp) | [View](390x844/hit-head.webp) | — |
| Directional damage | [View](1920x1080/damage.webp) | [View](390x844/damage.webp) | — |
| Achievement banner | [View](1920x1080/achievement.webp) | [View](390x844/achievement.webp) | [View](1440x900/achievement.webp) |
| Medal banner | [View](1920x1080/medal.webp) | [View](390x844/medal.webp) | — |
| Test Site with Wave 8B room limits | — | — | [View](1440x900/cap-48.webp) |

## Release checks

- `npm test` passed all 775 tests with zero skipped. Both optional Chromium tests ran, including the offline menus and HUD lifecycle test. One earlier run under simultaneous rendering failed the Brig and Tariq cover check. It passed alone and on full reruns.
- `npm run build` completed the distribution verifier. `npm run worker` completed successfully.
- All 14 offline HTML files fit the strict 2,500,000-byte limit.

| Offline page | Bytes |
| --- | ---: |
| blockzero.html | 2,467,693 |
| ironveil.html | 2,166,988 |
| ironroad.html | 1,916,140 |
| ionwake.html | 1,836,214 |
| wreckforge.html | 1,770,014 |
| breakwater.html | 1,693,798 |
| apexgt.html | 1,652,120 |
| coastline.html | 1,639,121 |
| afterglow.html | 1,587,508 |
| starvault.html | 1,546,561 |
| sunspire.html | 1,482,503 |
| skyloom.html | 1,442,730 |
| frostline.html | 1,440,666 |
| lantern.html | 745,846 |
