// What changed in each game, written for players. Newest first.
// Add a line here when a release changes something people will notice.
const n = (date, title, text) => ({ date, title, text });

// These arrived for every game at once.
const everywhere = [
  n("2026-12-25", "12-Pillar AAA Visual Overhaul", "Upgraded Ironroad, Wreckforge, Ionwake, Breakwater, Coastline, Apex GT, Frostline and Sunspire Courtyard with style-adapted procedural surfaces, crisp normal/roughness contrast, backlit cloth and ice scattering, mirror reflections, water caustics, Fresnel rims, atmospheric haze and HDR bloom."),
  n("2026-12-25", "Quick Report on every game", "Spot a bug, visual glitch, control hiccup or idea? Tap the flag button in any game or on its page to send a quick privacy-safe report straight to our inbox."),
  n("2026-12-25", "Wave 5 · Smoother play for two", "Animated 3D diners visit Bento Kitchen Rush. Seated VIPs watch sculpted couture models in Starlight Runway. Explore Mosslight’s painted canopies, race sleek karts on textured asphalt in Turbo Bento Kart and unleash Fury auras aboard the phoenix airship in Paws & Fury. All five games render frames faster to target 120 FPS."),
  n("2026-12-25", "Five new 3D games for two", "Share a keyboard, plug in two controllers or invite a friend online. Cook in Bento Kitchen Rush, explore Mosslight, race in Turbo Bento Kart, style a show in Starlight Runway or brawl in Paws & Fury."),
  n("2026-12-24", "Keep the party together", "Invite up to three friends with one link. Change games without sending a new invite, then start when everyone is ready."),
  n("2026-12-24", "A page of its own", "Screenshots, medals, high scores and your play time now live together here."),
  n("2026-12-15", "Favorites and sign-in", "Star a game to keep it close, connect BotBento and invite a bot to play."),
];
const race = n("2026-12-14", "Race, watch and save", "Open a private link to race friends, let others watch, and pick up a paused run later.");
const streaming = "Artwork now arrives while you play, so the first run starts sooner. Movement is smoother on fast displays.";

const wave11 = n("2026-12-25", "Wave 11 · Touch and controller upgrades",
  "Steer with a floating analog thumbstick while using both action buttons. The phone app’s WebView now limits rendering resolution for smoother play. Turbo Bento Kart accelerates automatically after GO on touch. Navigate every menu in all five co-op games with a controller, no mouse needed.");

const wave9 = n("2026-12-25", "Wave 9 · Play together",
  "Find 2P Co-Op in the gallery, start a local game or join by code. Settings remembers your music and effects levels, rumble, split layout, graphics quality and FPS counter.");

const wave7 = n("2026-12-25", "Wave 7 · One code, more rounds",
  "Join any co-op game with a six-character room code. Stay in the room for a rematch or the next stage. " +
  "Serve seated diners under the Night Market sakura in Bento Kitchen Rush. Time a Rocket Start to 3-2-1-GO and enjoy the victory cam in Turbo Bento Kart. " +
  "Bounce off your partner’s head to reach nine Golden Firefly Relics in Mosslight. Pose for the paparazzi in Starlight Runway’s couture finale. All three venues hit sub-8 ms frame times at the 95th percentile in our 720p test. " +
  "Climb from B to SS in Paws & Fury’s Combo Style grades, then celebrate a slow-motion KO with a victory pose.");

const waveB = n("2026-12-25", "New light in six worlds", "See sunlit wings in Skyloom, rain on Afterglow’s roofs, silk banners in Ironveil Duel, plasma gates in Starvault, polished karts in Turbo Bento Kart and glowing lanterns in Bento Kitchen Rush.");

const waveC = n("2026-12-25", "Light across four worlds", "See sparks fly in Paws & Fury, catch reflections in Mosslight’s streams and on Starlight Runway’s catwalk, and light up paper lanterns in Lantern Atlas.");

const own = {
  coastline: [race, n("2026-12-14", "Coastline opens", "3.2 km of wet cliff road, traffic to overtake and the Mistral GT.")],
  skyloom: [waveB, race, n("2026-12-14", "Skyloom opens", "Rings to thread and gardens to pass above the clouds.")],
  afterglow: [waveB, race, n("2026-12-14", "Afterglow opens", "The evening post run over the rooftops, with gaps, banners and lost letters.")],
  breakwater: [race, n("2026-12-14", "Breakwater opens", "A rescue boat, a rising sea and beacons to light before landfall.")],
  ionwake: [race, n("2026-12-14", "Ionwake opens", "24 gates across a mirror lake, with a safe line and a fast one.")],
  frostline: [race, n("2026-12-14", "Frostline opens", "The Glacier Dart, a sunrise descent and gates to carve through.")],
  starvault: [waveB, race, n("2026-12-14", "Starvault opens", "Plasma rings, pylons and the Valkyrie Pod above a gas giant.")],
  sunspire: [race, n("2026-12-14", "Sunspire Courtyard opens", "Talk to the market, follow the clues and wake the seal.")],
  ironveil: [
    waveB,
    n("2026-12-23", "Smoother duels", streaming),
    n("2026-12-21", "New fighters and arenas", "Fully animated fighters with their own weapons, carved arenas and glowing effects."),
    n("2026-12-20", "Fight people", "Live online duels, two players on one keyboard, and seats for friends who want to watch."),
    n("2026-12-20", "Choose your fight", "Pick a fighter and a stage in 3D, with a new fight display."),
    n("2026-12-17", "Ironveil Duel opens", "One-on-one fights with combos, energy waves and EX supers."),
  ],
  ironroad: [
    n("2026-12-23", "Smoother driving", streaming),
    n("2026-12-22", "Ironroad opens", "Five rivals, a broken freight overpass and one very hot engine."),
  ],
  wreckforge: [
    n("2026-12-23", "Smoother driving", streaming),
    n("2026-12-22", "Wreckforge opens", "A quarry at dusk where every tower falls one column at a time."),
  ],
  apexgt: [
    n("2026-12-23", "Smoother driving", streaming),
    n("2026-12-22", "Apex GT opens", "A full GT field on a wet harbour circuit at twilight."),
  ],
  blockzero: [
    n("2027-01-01", "Half Auto HDR GPU bandwidth, Broadcast Spectator Director & live Settings Crosshair / Quick Profiles", "Halved multisampled HDR and depth framebuffer memory on Auto and Medium presets (94.9 → 47.5 MiB at 1080p via 2× MSAA while preserving explicit 4× MSAA and High/Ultra SMAA), eliminated unread per-pass depth resolves and redundant target resizes, and removed per-frame post allocations. Upgraded live spectating into an esports-style Broadcast Director card with team accent, color-coded HP bar, weapon/ammo/vehicle readout, K/D and streak badge, clickable Prev/Cam/Next controls and non-overlapping Killcam stacking at zero steady-state DOM churn. Added a split Daylight / Neon Night live Crosshair and HUD preview inside Settings → Gameplay and one-click Smooth, Balanced, High and Ultra Quick Profiles with live FOV/scale/AA telemetry inside Settings → Graphics."),
    n("2027-01-01", "Lossless anti-lag optimization: zero mid-fight layout reflows, calmer radar, half far-shadow work & faster recovery", "Cut frame lag and micro-stutters across desktop, laptop and mobile with zero loss in visual quality: submitted island shadows and opaque draws sooner on High/Ultra (cutting late frames on Verdant Nexus and Neo Rebirth from 318 to 273 with zero changed pixels), eliminated mid-combat getBoundingClientRect layout reflows (336 → 0 reads per 120 frames with active pings), calmed 2D radar uploads to 20 Hz with idle skip (staying 30 Hz under UAV), halved far-cascade shadow map redraws while keeping close shadows crisp every frame, sped up automatic lag recovery from 3.75 s to 1.30 s with 2× faster sharpness recovery, cut parked-frame matrix work by 59–65% and ground queries to zero, and slashed combat impact memory allocations by 49–63%."),
    n("2027-01-01", "Sky-drop altimeter & descent audio, warmup countdown banner, live Gunsmith stat deltas & loadout presets", "Upgraded Battle Royale and Resurgence sky-drops with a glassmorphic altimeter HUD showing live altitude gauge, dive/glide sink rate, draining drop-shield bar, air-rush rim glow, procedural wind rush, canopy deploy snap and landing audio, plus a top-center warmup staging banner with combatant/squad counts and a gold 3-second countdown fuse. Upgraded Gunsmith with hover and keyboard/gamepad focus stat comparison deltas (green gains, crimson tradeoffs, dual-segment bars and inverted aim/reload/recoil handling without flickering the 3D turntable), active primary/secondary preset summaries, one-click Clone Slot and Reset Attachments."),
    n("2027-01-01", "Zero mid-match shader links, spring weapon feel, clearer 3D pings, storm-edge alerts & Poly Haven 3D library previews", "Eliminated remaining in-match projectile shadow shader links and saved 7.91 MiB of 1080p SMAA storage with pixel-identical rendering and 0/0/0 map-cycle residency growth on hardware RTX 5050 benchmarks. Upgraded first-person weapon feel with look-turn sway damped 80% in ADS, tactile crouch-slide cant, critically-damped ADS/recoil recovery and zero-GC updates across all 18 firearms; upgraded 3D world pings with move/vehicle/danger badges, distance tags, aim-through crosshair auto-fade and safe edge chips; added a distinct Battle Royale / Resurgence storm-edge vignette and safe-zone warning pill plus fixed landscape phone radio callout placement. Enabled live 3D glTF previews for all 135 Poly Haven CC0 models on /library alongside Studio, Daylight and Cyber Rim lighting, adaptive metric floor grids and Prev/Next keyboard stepping."),
    n("2027-01-01", "Distant vista & Spire horizon polish, compass radar, BR squad cards, polished kill feed & 3D Asset Library preview", "Upgraded Spire District’s dusk sky and perimeter towers with unified amber-to-indigo Mie scattering, glass reflections and warm/cool lit offices, and gave Depot, Testsite and Skydeck distant vistas height-aware atmospheric depth, sunlit rims and hot-core warning beacons at zero added draw calls or samplers. Overhauled the tactical radar with a rotating N/E/S/W compass bezel, player FOV vision cone, sharper heading-oriented vehicle markers, pulsing supply-drop beacons and storm boundary tint; added pooled Battle Royale / Resurgence Squad Status cards (alive, HP, vehicle, redeploying and distance) and glassmorphic kill-feed pills with zero mobile overlap. Upgraded the public /library page with quick filter chips, active filter pills, structured Copy for Agent / JSON exports and a lazy-loaded interactive 3D GLB Asset Inspector."),
    n("2027-01-01", "12-pillar skyline, backlit Thousand Sunny sails, hot-core explosions, tactical audio & Career dashboard", "Upgraded Skydeck’s distant skyline with height-aware Mie atmospheric haze, per-office glass Fresnel reflections and hot-core aviation beacons, enhanced the Thousand Sunny harbor ship with backlit woven canvas sails, damp waterline timber and warm incandescent deck lanterns, and sharpened wet-city rain streaks and three-ring puddle ripples at zero added draw calls or samplers. Overhauled combat impacts with white-hot-to-orange fireball explosions, material-aware metal ricochet sparks vs concrete dust craters, incandescent supply-drop flares, weightier close/distant blast audio, indoor early reflections and gunfire ducking under hit/headshot cues. Rebuilt the Career dashboard with full Combat Record analytics, Tactical Highlights, 6-class Weapon Mastery progress bars and a live Next Unlocks spotlight across desktop and mobile."),
    n("2026-12-26", "12-pillar first-person weapons, molten Thermal Katana, 1-tap mobile callouts, gamepad polish & 100-player speedup", "Upgraded every first-person firearm and the 3D Gunsmith turntable with directional Fresnel rim sheen, receiver and magwell crevice shading, brushed-steel vs matte-polymer roughness, white-hot incandescent holo reticles and emerald tritium beads, and a forged Thermal Katana with a travelling white-orange-crimson molten cutting edge and hotter slash trail—at zero extra draw calls or samplers. Added 6 one-tap tactical quick-callouts inside the live chat drawer (defaulting to Team on touch), fixed mobile Chat and VICTORY header clearance beneath hosted Report/Pause buttons, unified Xbox/PlayStation controller legends across Lobby, Gunsmith, MELEE and Post-Match Results, and cut Verdant Nexus 100-player p95 tick time by 88% and fleet p99 by 112×."),
    n("2026-12-25", "Synced directory intermission countdown, mid-break rejoin recovery & zero-overlap Rank Up header", "Synced post-match break countdowns across managed and Battle Royale / Resurgence directory rooms, restored the post-match scoreboard and Next Match card when reconnecting during an intermission, docked Rank Up and achievement banners cleanly inside the results header so they never overlap stats on desktop or mobile, added Reload to the Combat Shortcuts modal, and verified 147–222 FPS native 1080p hardware performance with 0 first-shot shader hitches across all 12 visual pillars."),
    n("2026-12-25", "12-pillar AAA graphics upgrade: water caustics, woven backlit flags, carbon vehicles & Fresnel rim lighting", "Applied the full 12-pillar visual standard across Block Zero at zero extra draw calls and zero extra texture samplers: animated shallow-water caustics and sharper wet-puddle reflections across Verdant Nexus, Neo Rebirth, Coastal Meridian and Neon Quay; sun-aligned backlit subsurface scattering on foliage, awnings, ice-blue Frost Station snowdrifts and woven stitched flags across all 12 arenas; woven carbon fiber, riveted gunship panels, wheel-well/underbody AO, visible nitro/exhaust flames and white-hot incandescent lamps on vehicles; and directional Fresnel rim lighting with grounded boot contact AO across all 20 operators."),
    n("2026-12-25", "Post-match blueprint rotation card, upgraded Tactical Radio, active-speaker dock & resume hardening", "Added a live Next Match tactical blueprint card on the post-match scoreboard with room-synced rematch countdown bar, host vs follower role pills and clear Next Match / Waiting for host buttons. Upgraded Tactical Radio with color-coded icons and 1–6 badges, added a live active-speaker dock and mic-status indicator (MIC LIVE / HOLD V · PTT / MUTED / DEAFENED), grouped Shortcuts into Combat, Tactical & Loadout, and Squad & Comms, and hardened live-room resume deadlines under multi-client reconnect stress."),
    n("2026-12-25", "Server browser overhaul, live connection telemetry, 1-click reconnect & faster Verdant startup", "Upgraded the Server Browser with smart open/populated/low-ping sorting, instant search, Hide full toggle, direct room-code/link Join & Watch, color-coded ping pills, human/bot occupancy bars, and cancellable Connecting state. Added in-match 4-bar signal & RTT telemetry with JITTER/LOSS alerts, a non-blocking Reconnecting/Restored banner, 1-click lobby Reconnect after a drop, live squad connection status, smoother high-speed vehicle remote interpolation, faster RTT stabilization, and an 80× faster Verdant Nexus first simulation tick."),
    n("2026-12-25", "120 FPS GPU shader pre-warm, 3D Thermal Katana Gunsmith tab, Combat Medals & MVP Scoreboard", "Eliminated first-shot shader hitches and cut HDR VRAM while reaching 200–294 FPS on hardware 1080p GPUs. Added a dedicated MELEE tab in Loadout with a live 3D rim-lit Thermal Katana turntable, indoor-muffled wet-city rain ambience, queued Combat Medals (First Blood, Headshot, Longshot, Thermal Blade, Vehicle Takedown, Squad Wipe, Sky Drop), cleaner Killcam & Spectator telemetry bars, and a gold MVP crown with personal match summary on the scoreboard."),
    n("2026-12-25", "Multi-state hitmarkers, directional damage arcs & tactical combat audio", "Added four distinct crosshair hitmarkers (body white, armor/vehicle cyan shatter, headshot gold, crimson double-X kill confirm with skull badge), pooled directional incoming-damage arcs around the reticle, crisp headshot dink, armor shatter and kill-confirm thump audio cues, new radio callouts (First Blood, Clean Blade Takedown, Enemy Vehicle Neutralized, Rampage) and tight 390px/320px mobile HUD clearance."),
    n("2026-12-25", "Rim-lit Gunsmith showcase, attachment camera focus & ejected brass casings", "Upgraded the 3D Gunsmith with warm/cool 3-point rim lighting, smooth inertia drag, automatic camera zoom onto optics/muzzles/grips/mags, and restored in-match micro-metal grain—plus tactical canted sprint holds, spring-damped ADS recoil settle, zero-GC ejected brass shell casings and subtle post-burst barrel heat smoke."),
    n("2026-12-25", "Night-city rain, volumetric vehicle headlights & HDR combat lighting", "Added single-draw diagonal rain streaks with indoor roof masking across wet urban arenas, soft volumetric headlight beams on the Lamborghini Terzo Millennio, Quadra V-Tech and Kusanagi GT, a sweeping night searchlight on the Mi-24 Hind, electric-cyan Kestrel-77 rail tracers and pooled dynamic muzzle-flash lighting—all at zero GC and unchanged Frost Station draw budgets."),
    n("2026-12-25", "Drivable Kusanagi GT Cyberpunk Motorcycle with dynamic turn banking", "Added the crimson artist-sculpted Kusanagi GT superbike across Verdant Nexus, Neo Rebirth and Coastal Meridian alongside the Lamborghini Terzo Millennio, Quadra V-Tech and Mi-24 Hind—featuring smooth lean-into-turns banking, glowing cyan wheel rims, twin exhaust nitro flames, 2-seat pillion shooting, 1-draw parked batching and its own KUSANAGI GT glass HUD."),
    n("2026-12-25", "Photorealistic 2K Depot, Skydeck & Testsite — all 12 arenas complete", "Upgraded the final three arenas (Depot, Skydeck and Testsite) with 2K Poly Haven photographic concrete, rusted corrugated steel, rooftop twilight reflections, HDR skies and equipment atlases—preserving baked lighting and draw budgets while cutting 1.48 MB from Testsite."),
    n("2026-12-25", "Cyberpunk Thermal Katana, luminous slash trails & combat impact sparks", "Upgraded melee (slot 3 and quick-melee F) to a forged-steel Thermal Katana with a pulsing superheated orange-crimson edge, sweeping first-person slash trail arc, blade inspect on I, bouncing impact sparks on slashes and close headshots, and new draw/clash sounds."),
    n("2026-12-25", "Drivable Cyberpunk Quadra V-Tech + multi-car fleet", "Added the artist-sculpted Quadra V-Tech muscle coupe across all six vehicle arenas alongside the Lamborghini Terzo Millennio and Mi-24 Hind, with twin exhaust nitro plumes, glowing crimson tailbar, sharper drift handling, bot driver routing, and its own QUADRA V-TECH glass HUD."),
    n("2026-12-25", "Photorealistic Canyon Outpost, Coastal Meridian & Spire District", "Overhauled the final three outdoor arenas with 2K Poly Haven photographic concrete, brick, stucco, desert stone and wet asphalt, sculpted sandbags, crates, traffic lights and vending machines, HDR skies and golden-hour puddle reflections—all running at 45–57 draw calls."),
    n("2026-12-24", "A quicker lobby", "Connect to BotBento while the arenas load. Map previews keep your selection in place, and Quick Play fits on smaller phones."),
    n("2026-12-24", "Tactical vehicle HUD, sky-reflected hypercar/gunship lighting and smooth transitions", "Added a sharp glass HUD for the Terzo Millennio (km/h, nitro, hull, seats) and Mi-24 Hind (altitude, climb, grav-chute bailout), tuned sky-reflection lighting and full-wheel spinning on both vehicles while halving Lamborghini draw calls, replaced lobby/match white flashes with smooth dark fades, and brightened lobby arena cards."),
    n("2026-12-24", "20 photorealistic operators, fixed preview faces and BR-only crowds", "Added six new Vanguard specialists (Layla, Ghost, Karim, Sora, Dante and Maya) for 20 total operators, fixed 3D studio face textures and regenerated all matching portrait cards, kept street crowds exclusively in Battle Royale and Resurgence, and improved lobby sign-in and crisp display scaling."),
    n("2026-12-24", "Photorealistic Frost Station & Olive Citadel + faster Neo Rebirth", "Upgraded Frost Station and Olive Citadel with 2K Poly Haven photographic snow, weathered bunker steel, limestone masonry, carved cobbles, tatreez market canopies, woven linen flags and HDR skies at 43–63 draw calls, and batched Neo Rebirth down from 139 to 81 draw calls with zero visual loss."),
    n("2026-12-24", "Smoother vehicle chase camera, safe exits and cleaner respawns", "Rebuilt the driving and flying chase camera with sub-tick vehicle smoothing and zero per-frame allocations, added 16-angle safe vehicle exits that avoid walls and kill-water, fixed Neo Rebirth shore water hazards and tightened sky-drop, wreck and spectator transitions."),
    n("2026-12-24", "Photorealistic Neon Quay & Chrome Helix + woven linen flags", "Rebuilt Neon Quay and Chrome Helix with 2K Poly Haven weathered concrete, rusted cranes and mirror-wet rain streets, real artist-sculpted storefronts, vertical neon signs and vending machines at 50 draw calls, and upgraded waving flags across arenas to photographed linen cloth with animated folds."),
    n("2026-12-24", "Lamborghini Terzo Millennio hypercar & Hind Attack Helicopter", "Replaced procedural vehicles with real artist-sculpted 3D models: a carbon-fiber Lamborghini Terzo Millennio with glowing orange turbine wheels and an armed Hind Attack Helicopter with spinning main and tail rotors."),
    n("2026-12-24", "Thousand Sunny harbor ship floating on coastal waters", "Added the Thousand Sunny moored in the ocean waters off Verdant Nexus Solar Harbor, Neo Rebirth Harbor and Coastal Meridian with warm deck lanterns and gentle wave motion."),
    n("2026-12-24", "Photorealistic Cyberpunk overhaul for Verdant Nexus & Neo Rebirth", "Upgraded Verdant Nexus and Neo Rebirth with 2K Poly Haven photographic PBR concrete, cracked wet asphalt and forest textures, real HDRI skies, weathered lobbies and 11 artist-sculpted 3D Cyberpunk skyscrapers, billboards, vertical neon signs, vending machines and wall computers."),
    n("2026-12-24", "Photorealistic Cyberpunk operators and real human street pedestrians", "Rebuilt all six Cyberpunk operators (Zara, Kade, Nyx, Riot, Tariq and Valk) with rigged human meshes, 2K leather/tactical PBR, armored LED collars, keffiyeh and tatreez rig details, and replaced city crowd silhouettes with animated human pedestrians."),
    n("2026-12-24", "Filmic Cyberpunk color grading, wet rain-puddle reflections and matte-obsidian vehicles", "Added split-toned filmic grading with luma-weighted grain, mirror-wet rain-puddle specular reflections on streets, volumetric urban smog on night city maps and a dark matte-obsidian/crimson finish on vehicles at zero extra render passes."),
    n("2026-12-24", "BR & Resurgence sky-drop, pre-game warmup and tactical voice announcer", "Added an 8-second pre-game combat warmup, high-altitude sky-drop with grav-chute steering, 4.5-second drop shield on air redeploys, 5-stage storm pacing, a tactical voice announcer and snappier movement/aim assist."),
    n("2026-12-24", "Sculpted cyber vehicles, photoreal weapons and scanned PBR surfaces", "Replaced vehicles with a sculpted Cyber-Interceptor and Cyber-Valkyrie gunship, fixed real weapon/skin streaming in spectator and killcam views, added ambient citizens across city maps, upgraded all 18 weapons with battle-worn micro-metal PBR, sharper holo reticles and glowing tritium iron sights, and added scanned concrete/brick deep-normal PBR with golden-hour sun-scatter bloom."),
    n("2026-12-24", "Verdant Nexus — 560×560m Cyberpunk City & Forest BR Mega-Map", "Added Block Zero's twelfth and largest arena: 9.5× the area of Neo Rebirth with downtown cyberpunk skyscrapers, 11 enterable multi-story buildings, geodesic Bio-Domes, Solar Harbor, pine forest ridges and 128 sky-drop zones."),
    n("2026-12-24", "Kestrel-77 rail marksman, Pulse-99 LMG and four prestige finishes", "Added the Kestrel-77 16-round rail marksman rifle, the Pulse-99 65-round drum LMG, and four 1024px prestige finishes: Verdant Cyber, Solar Chrome, Sakura Neon and Al-Quds Gold."),
    n("2026-12-24", "Top-down map blueprints and clear mode cards", "Added interactive overhead tactical blueprints with size, player cap and vehicle tags across all arenas, plus visual mode playlist cards in the lobby."),
    n("2026-12-24", "3–4× faster frame pacing with full visuals", "Added frustum culling, distant operator pose LOD, shared shader caching, frozen static matrices and zero-allocation render loops while keeping every shadow, reflection and 3D prop."),
    n("2026-12-24", "Pro controller feel and live button prompts", "Added Call of Duty aim curves, target-friction aim assist, four controller presets, categorized Mouse/Controller/Touch settings, full LB/RB lobby navigation and live Xbox/PlayStation/KBM button badges across the HUD."),
    n("2026-12-24", "Polished menus, controls and party stability", "Hardened 120 Hz rooms and lobby parties against drops, synced Server Browser settings both ways, refined Escape navigation and updated every control shortcut."),
    n("2026-12-24", "Upgraded map graphics across all 11 arenas", "Added 460+ artist-crafted 3D props, sharper anisotropic textures, wet-road reflections, illuminated fixtures and high-resolution skies across every map."),
    n("2026-12-24", "Rock-solid online connections", "Fixed drops between matches, frozen inputs after reload, false squad wipes on brief disconnects, and added instant wake-reconnect with faster loading chunks."),
    n("2026-12-24", "Resurgence supply drops", "Parachuting supply crates land inside the safe zone with signal flares, refilling ammo and shield, unlocking field loadout swaps and shaving 6 seconds off downed teammates’ respawn."),
    n("2026-12-24", "Stand with your squad in the lobby", "Friends on the same room code or invite now stand beside your operator in 3D with their own operator, weapon and Ready status."),
    n("2026-12-24", "Squad pings and final-kill finish", "Mark enemies, vehicles and routes in 3D with Z or middle-click, chain multi-kill streaks and watch a slow-motion final-kill finish."),
    n("2026-12-24", "Bots take the wheel", "Your squad’s bots drive Rovers, fly helicopters and man the guns. They give up their seat when you want it."),
    n("2026-12-24", "Jump out and glide", "A grav-chute opens when you leave a helicopter in the air. Steer it down, or cut it early."),
    n("2026-12-24", "See how you were beaten", "A clearer radar, a recap after each death and a closer look at your weapon."),
    n("2026-12-24", "Neo Rebirth and Resurgence", "A large island for squads. Your team can bring you back while one of you still stands."),
    n("2026-12-24", "Neon Quay, Frost Station and more", "New battlegrounds: two night arenas, two snow maps, Canyon Outpost, Coastal Meridian and Spire District."),
    n("2026-12-24", "Rovers and helicopters", "Drive across the larger maps or fly over them."),
    n("2026-12-24", "New operators and the GL-40", "Six cyberpunk operators, a grenade launcher and five ready-made loadouts."),
    n("2026-12-24", "Hear where they are", "Recorded weapon sounds, footsteps for each surface and sound that follows walls."),
    n("2026-12-23", "Block Zero opens", "Private matches, public servers, bots, the Gunsmith and a ranked two-minute run."),
  ],
  crumbcircuit: [
    n("2027-01-02", "Ready on the grid", "The game checks effects while your course loads to reduce pauses when the lights change or you hit your first boost."),
    n("2027-01-02", "Back on track", "Continue opens on your saved course. Fast displays keep the picture steady through brief dips, and the podium loads with the track for a quicker finish photo."),
    n("2027-01-01", "Straight to the countdown", "On supported browsers, the race now prepares sound in the background while the track loads. The engines and race effects share one audio output."),
    n("2027-01-01", "Smoother starts", "The race now prepares boost flames, countdown and crossing effects before the lights go out. Fewer offscreen objects need drawing, with the same detail, shadows and reflections."),
    n("2027-01-01", "The finish photo", "See your cars together on the podium. Check each driver’s stars, get a tip for your next attempt and see how close you came to your best solo time."),
    n("2027-01-01", "Rocket riders", "Pick a rabbit, fox, panda or frog and race through three new sets. Roll through gold hoops, time your drift release and launch rolling obstacles out of your way. Collect three stars per course and race your best solo splits."),
    n("2027-01-01", "The house cup", "Drive four die-cast cars around the kitchen, lounge and loft. Race a friend in split-screen or online, or draft together to share a boost."),
  ],
  bentokitchen: [
    wave11, waveB,
    n("2026-12-25", "Back at the harbor", "Spot the torii and sailboat among the islets. Browse ten illustrated recipes and discover four special events on Story days."),
    wave9, wave7,
    n("2026-12-25", "Grow a bistro together", "In Story Campaign, expand your stall onto the Garden Terrace and add a VIP wing. Plant, water and harvest crops, buy 5 machines and master 10 recipes. Your co-op bistro saves on the host’s device so you can pick up together next time."),
    n("2026-12-25", "Choose your pace", "Relax in Cozy Bistro or race the clock in Classic Rush at Harbor Stall, aboard the Bamboo Express and under the Night Market lanterns."),
  ],
  turbokart: [wave11, waveB, n("2026-12-25", "Grand Prix", "Race for a trophy across three courses and beat your best laps among Coral palms and Lantern Skyway cherry blossoms."), wave9, wave7, n("2026-12-25", "The first Team Cup", "Race three courses with a partner or challenge a friend in split-screen or online.")],
  pawsfury: [wave11, waveC, wave9, wave7, n("2026-12-25", "Welcome to the gauntlet", "Team up against Mecha-Tanuki or take on a friend in a three-stock duel.")],
  mosslight: [wave11, waveC, wave9, wave7, n("2026-12-25", "Two lanterns, one path", "Grow bridges and turn mirrors as Pip and Lumi. Wander apart and the shared view splits to follow you both.")],
  starlight: [wave11, waveC, n("2026-12-25", "Couture Lookbook", "Find pieces on glowing racks, walk beneath the Riviera flower arch and unlock signature pieces in the Lookbook."), wave9, wave7, n("2026-12-25", "Opening night", "Cut, stitch and dye two looks, then hit the pose cues together or compete in Style-Off.")],
  lantern: [waveC,
    n("2026-12-14", "New gardens", "Each garden has its own lagoon, colours and light. Share one and it opens as a playable puzzle."),
    n("2026-12-14", "Lantern Atlas opens", "Turn the tiles, light every lantern and build puzzles of your own."),
  ],
  nitrowash: [
    n("2026-12-25", "Nitro Wash opens", "Six war-cars, a flooded red canyon and a storm behind you. Draft, drift and splash to fill the bottle, then light all four jets."),
  ],
};

export const notes = Object.fromEntries(Object.entries(own).map(([id, list]) =>
  // A game never lists something that happened before it opened.
  [id, [...list, ...everywhere.filter(note => note.date >= list.at(-1).date)].sort((a, b) => b.date.localeCompare(a.date))]));
/** When each game first opened. */
export const added = id => own[id].at(-1).date;
/** One entry for each game, for the home page: its own newest news, newest game first. */
export const latest = () => Object.entries(own)
  .map(([id, list]) => ({ id, ...list.reduce((a, b) => (b.date > a.date ? b : a)) }))
  .sort((a, b) => b.date.localeCompare(a.date) || added(b.id).localeCompare(added(a.id)));

// How long one Standard run takes, from full runs by the pace bot.
export const runLength = {
  crumbcircuit: ["3 laps", "House race"],
  coastline: "1 min", skyloom: "50 sec", afterglow: "1 min", breakwater: "50 sec", ionwake: "45 sec", frostline: "50 sec", starvault: "50 sec",
  mosslight: ["3 chapters", "Choose a starting point"], starlight: ["3–4 min", "Three rounds"],
  bentokitchen: ["90 sec", "Per Story day"], turbokart: ["3 laps", "Team Cup"], pawsfury: ["4 waves", "Plus a boss"],
  sunspire: "1 min", ironveil: ["Best of 3", "Short rounds"], ironroad: "70 sec", wreckforge: "80 sec", apexgt: "70 sec", blockzero: ["2 min", "Ranked run"], lantern: ["No clock", "At your pace"], nitrowash: "70 sec",
};
