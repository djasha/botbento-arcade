# Block Zero key art

The arcade cover and the shareable GLB both come from the game's own operators, weapons and map. Run this again after
the operators change. It needs Blender 5, Python with Pillow and NumPy, Playwright, and `npx vite --port 5391`.

The sky is [The Sky Is On Fire](https://polyhaven.com/a/the_sky_is_on_fire) from Poly Haven (CC0). Save the 4K HDR as
`$KEY/hdr/the_sky_is_on_fire.hdr`.

```sh
export KEY=/tmp/bz-key CORE=$PWD; cd scripts/blockzero/keyart
python maps.py $CORE $KEY/tex                                   # plain maps from the packed art
node pose.mjs $KEY/glb                                          # three operators, frozen in game poses
blender -b -P shot.py -- $KEY/final.png 1 320                   # path-traced, 2176 x 1360
python grade.py $KEY/final.png $KEY/cover.png                   # glow, embers and colour
python bake_model.py $KEY/glb/leader.glb $KEY/tex 2 bx14 $CORE/src/games/blockzero/model-data.js 19000
```

Save `cover.png` as `public/covers/blockzero.webp` (2176 x 1360) and `public/blockzero/poster.webp` (1280 x 800), then
run `node scripts/blockzero-chrome.mjs --covers` for the picture of the GLB. The arcade prints the title over the lower
left of the cover, so keep that corner quiet and leave the wordmark out.
