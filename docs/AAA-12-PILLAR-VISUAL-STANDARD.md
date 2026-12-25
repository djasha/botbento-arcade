# The 12-pillar visual standard

Every 3D cabinet in the Arcade should look finished: surfaces have grain, metal differs from cloth, things sit on the ground, and light has a source. This page lists the twelve things that get a game there, how to bend them to its art style, and the helper that does most of the work: [`src/pbr-craft.js`](../src/pbr-craft.js).

**The style comes first.** The pillars are tools and not a look. A storybook village with cracked, gritty walls has failed this standard just as surely as a desert race with plastic rocks. Decide what the world is, then decide how loudly each pillar speaks.

Two games use all twelve and are the working examples: [Ironroad](../src/games/ironroad/) (desert race) and [Wreckforge](../src/games/wreckforge/) (dusk quarry).

## The pillars

| # | Pillar | What it must achieve | Helper |
| --- | --- | --- | --- |
| 1 | Procedural noise | No surface is one flat colour. Large shapes, mid stains and fine grain are all present | `noiseField`, `crackField`, `craftMaps` |
| 2 | Normal mapping | Light catches cracks, seams, weave and rivets when it moves | `craftMaps`, `surfaceDetail` |
| 3 | Roughness | Chrome, brass and wet road shine. Rust, stone, cloth and dust do not. No material has one roughness everywhere | `craftMaps`, `surfaceDetail` |
| 4 | Ambient occlusion | Hollows, seams and undersides are darker | ORM map, `surfaceDetail` |
| 5 | Soft directional shadows | One clear sun, soft edges, and a dark patch where things touch the ground | `createContactShadow` |
| 6 | Subsurface light | Flags, leaves, sails, paper and snow lips glow when lit from behind | `translucent`, `bannerGeometry`, `windBlown` |
| 7 | Planar reflection | Still water and wet floors mirror the real scene | `createMirror`, `MIRROR` |
| 8 | Caustics | Shallow water throws moving threads of light on its bed | `createWaterMaterial`, `CAUSTICS` |
| 9 | Fresnel rim | Edges facing the sun catch it, so shapes separate from the background | `rimLight` |
| 10 | Atmospheric depth | Far things sink into air that is brighter towards the sun | per game, see below |
| 11 | Emissive bloom | Lamps, flames and glints glow. Paint, sand and sky do not | `hotCore`, `createHdrFinish` |
| 12 | ACES tone mapping | Bright light rolls off to white and never clips to a flat patch | `useFilmic`, `createHdrFinish` |

If a pillar has no place in a game, leave it out and say so in the game's README. A game with no water needs no caustics.

## Three palettes

`CRAFT_STYLES` in the helper holds starting numbers for each. Tune from there.

### Gritty and desert (`CRAFT_STYLES.gritty`)

Ironroad, Wreckforge, war zones, ruins, mines.

- **Surfaces:** `rock`, `sand`, `rust`, `panel`, `asphalt`. Strong bump, deep hollows, roughness mostly above .7.
- **Contrast:** a little polished chrome or bare steel beside a lot of matte dust. The shine only reads because the rest is dull.
- **Light:** a low, warm sun with cool fill in the shade. Amber rim, on the sunward side only.
- **Air:** dust banks that drift and brighten towards the sun.
- **Glow:** flames, furnaces and lamps. Keep a wide gap between them and sunlit sand.
- **Backlit:** torn war flags, tarps, awnings.

### Wet, twilight and tactical (`CRAFT_STYLES.twilight`)

Night cities, harbours, stealth, rain, neon.

- **Surfaces:** `asphalt`, `steel`, `panel`, wet concrete. Drop roughness to .1 to .3 in puddles and leave the rest above .6.
- **Contrast:** patches of wet and dry ground. A road that is wet everywhere looks like ice.
- **Light:** a dim, cool key and small, coloured lamps. Cool rim from the sky, warm rim from signs.
- **Air:** low mist with light cones near lamps.
- **Glow:** signs and lamps with white-hot cores and coloured edges.
- **Reflection:** this style earns a mirror more than any other.
- **Backlit:** umbrellas, paper lanterns, steam.

### Stylized, cozy and storybook (`CRAFT_STYLES.storybook`)

Villages, animals, picnics, puzzles, lantern festivals.

- **Surfaces:** `plaster`, `wood`, `cloth`, `snow`. Bump at about a third of the gritty value. Broad strokes, no cracks, no rust.
- **Contrast:** between hues, not between clean and dirty. Roughness stays between .55 and .95.
- **Light:** soft, high and warm. Shadows are tinted, never black. A wide, gentle rim.
- **Air:** pale haze that lifts distant hills towards the sky colour.
- **Glow:** windows and lanterns only, wide and faint.
- **Water:** clear and calm, with caustics you can see.
- **Backlit:** leaves, petals, sails, lantern paper. This is the pillar that sells the style.

## Recipes

### A material

```js
import { craftMaps, disposeMaps } from "../../pbr-craft.js";

const maps = craftMaps("rust", { repeat: 2 });
const rust = new THREE.MeshStandardMaterial({ ...maps, metalness: 1, roughness: 1 });
// On dispose: rust.dispose(); disposeMaps(maps);
```

Kinds: `rock`, `sand`, `asphalt`, `steel`, `panel`, `rust`, `cloth`, `wood`, `plaster`, `snow`, `water`. Each bakes once per session in 20 to 60 ms at 256 pixels. The maps are data textures, not canvases, so they also work in Node and in the offline pages, add nothing to a download, and come out the same on every machine.

### Grain on art that already has textures

One extra texture fetch adds normal, hollows and roughness on top of what is there.

```js
surfaceDetail(material, { map: craftDetail("rock"), scale: 1.35, bump: .6, cavity: .6, rough: .8 });
```

Use it once per material. For meshes without useful UVs, pass GLSL as `uv`.

### Rim, backlight and lamps

```js
const sun = { value: new THREE.Vector3(.3, .2, -1).normalize() }; // One object, shared by all.

rimLight(paint, { sun, tint: 0xffc890, strength: .8, power: 3.5 });
translucent(flag, { sun, tint: 0xff5a2a, thin: .4 });
hotCore(lamp, { white: .4, prism: 6 });
```

`sun` points from the scene to the light. Share the object and every hook follows when it moves.

### A flag

```js
const wind = { time }; // { value: seconds }, updated once a frame.
const material = windBlown(translucent(new THREE.MeshStandardMaterial({ color: 0x8a1c10, side: THREE.DoubleSide }), { sun }), wind);
const flag = new THREE.Mesh(bannerGeometry({ tatter: .4 }), material);
flag.customDepthMaterial = windDepth(wind);
```

The last line makes the shadow flap with the cloth. Dispose of that material as well.

### Contact

```js
car.add(createContactShadow({ width: 1.9, length: 4.4, feet: wheels.map(w => [w.x, w.z, .13, .2]) }));
```

A low sun throws shadows sideways and leaves the ground under a car lit, so it seems to float. This fixes that for one draw call. On cambered or bumpy ground, raise `lift`.

### Water and mirrors

```js
const mirror = low ? null : createMirror(renderer, scene, camera, { level: 0, every: 2, hide: [ground, water] });
const water = createWaterMaterial({ waves: craftDetail("water"), time, sun, sky: SKY_GLSL, mirror });
// Before the main draw, each frame:
mirror?.render();
```

`SKY_GLSL` defines `vec3 craftSky(vec3 dir)`. Many scenes look right with that alone, and it is almost free. A mirror draws the scene twice, so use it where buildings or fires stand over still water.

### Air

There is no helper for this one, because every game has its own height, colour and sun. The method:

1. Work in linear light, inside each material, so transparent things and far cliffs agree.
2. Mix two colours by the angle to the sun. The bright side should be close to the sky at the horizon.
3. Make the haze thicker near the ground.
4. For drifting dust, sample noise **at points in the air along the view ray**. Do not sample it at the surface you are looking at. That paints vertical curtains on cliffs. Ironroad's `hazeDrift` is a short example.

### The finish

```js
const { bloom } = CRAFT_STYLES.gritty;
const restore = useFilmic(renderer, .8);
const draw = createHdrFinish(renderer, scene, camera, { high: !low, ...bloom, prepare: () => mirror?.render(), grade: GRADE });
setDraw(draw); // null without WebGL, and the shell then draws the scene directly.
```

Bloom reads true HDR light, before tone mapping. Set `threshold` above your brightest sunlit surface, then make lamps several times brighter than that. If sand glows, raise the threshold. If a lamp looks like a yellow sticker, it needs `hotCore` and more intensity, not more bloom.

## Prompt playbook

Copy one of these, fill in the brackets and give it to whoever builds or reworks the game.

**Any game**

> Bring `src/games/[id]/` up to `docs/AAA-12-PILLAR-VISUAL-STANDARD.md` using `src/pbr-craft.js`. The world is [one sentence]. Start from the [gritty / twilight / storybook] palette. Name the three surfaces a player sees most and give each its own grain, relief and roughness. Name the one light source and make shadows, rim, haze and water agree with it. List any pillar that does not fit and why. Do not touch `sim.js` or the level data. Take the same screenshots before and after, compare them side by side, and report frame time for both on high and low quality.

**Gritty and desert**

> Matte dust everywhere, with chrome only on [parts]. Layered, cracked [stone] with darker seams. Torn [colour] flags lit from behind. Dust banks in the air that brighten towards a low sun. [Flames / furnace] must be the brightest thing on screen, with a white core and a coloured edge.

**Wet, twilight and tactical**

> Dry and wet patches on [ground], with real reflections in standing water. Lamps have hot cores and coloured falloff. Cool sky rim on every silhouette. Low mist between [buildings]. Blacks keep some blue in them.

**Stylized, cozy and storybook**

> Soft hand-painted [plaster, wood, cloth] with broad strokes and no grime. Tinted shadows. [Leaves / sails / lantern paper] glow when the sun is behind them. Clear shallow water with moving light on the bed. Bloom only on [windows and lanterns], wide and faint.

## Budgets

| Item | Limit |
| --- | --- |
| Frame at 1080p, high quality | 8.3 ms for 120 FPS on a mid-range GPU |
| Offline HTML file | 2.5 MB. `scripts/standalone.mjs` stops the build above that |
| New images or models for these effects | None. Generate them |
| Extra draw calls | One per contact shadow. Flags are instanced. A mirror adds about half the scene's calls each time it draws |

What the full set cost when it was added, measured as GPU time on an RTX 5050 laptop at 1080p while other work ran on the machine. Treat these as a guide:

| Game | Before | After |
| --- | --- | --- |
| Ironroad, high | 5.3 ms | 5.7 ms |
| Wreckforge, high, typical | 3.9 to 4.9 ms | 4.9 to 6.0 ms |
| Wreckforge, high, heaviest blast | 8.1 ms | 9.3 ms |

Most of Wreckforge's increase is its mirror. Drawing it smaller saved nothing, because the cost is in the objects and not the pixels. Drawing it every second frame saved about half.

On low quality, leave out the mirror and the rim light on buildings and cliffs. Keep relief, contact shadows, haze and tone mapping, because those carry the look.

## Mistakes to avoid

- **Cloning after hooking.** `Material.clone()` drops the hooks. Clone first.
- **Changing three's shared chunks.** Patch one material through `hook` and `inject`. A changed chunk leaks into every other game.
- **Forgetting the cache key.** Two materials with different patches and the same key share one shader. `hook` handles it.
- **Relief at full strength everywhere.** If you notice cracks before the shape of the cliff, halve the bump.
- **Rim light that fills shadows.** Wide rim on large surfaces erases the shadows on them. On ground and cliffs, keep it below .2 or let the shadow map gate it with `shadowed: true`.
- **Backlit cloth that turns neon.** A saturated colour lit evenly from behind clips to one flat patch. Keep `thin` low, start from a dull dye, and use `mask` to darken hems, seams and creases.
- **Bloom as a fix for dull lamps.** Raise the lamp's own light.
- **A mirror that shows nothing new.** If only sky would appear in it, paint the sky.
- **Effects in the simulation.** Everything here is drawing. Scores, replays and rooms depend on `sim.js` staying the same to the bit.
- **Textures in exported models.** `createAsset` must stay free of textures and give the same file each time.

## Before you call it done

- [ ] Before and after screenshots of the start, a busy moment and a wide view, looked at side by side
- [ ] Each of the main surfaces answers light differently
- [ ] Nothing floats: every vehicle and character has contact
- [ ] Shadows, rim, haze and water glints point to the same sun
- [ ] Nothing glows that is not a light, and no light is one flat colour
- [ ] Low quality still looks like the same game
- [ ] No console or WebGL errors, on high and low
- [ ] Frame time measured before and after, not guessed
- [ ] Every texture, material, geometry and target is disposed of
- [ ] `npm run build` and the tests pass, and the offline file is under its limit
