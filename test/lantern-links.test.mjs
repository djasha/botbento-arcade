import test from 'node:test';
import assert from 'node:assert/strict';
import {titles,collection} from '../src/catalog.js';
import {opening,grow,encode} from '../src/lantern/board.js';
import {publicLink,readCode,documentFor,forkLink} from '../src/lantern/portable.js';
import {serveSite} from '../worker/site.js';
import {matchCourse} from '../worker/board.js';

test("published games include the puzzle without making it a race",async()=>{
 const games=new Set(titles.map(g=>g.id));
 assert.equal(games.size,collection.length+1);
 assert(!collection.some(g=>g.id==="lantern"));
 for(const path of ["blockzero.html","artifacts/blockzero.glb","covers/blockzero.webp","covers/blockzero-model.webp","ironroad.html","artifacts/ironroad.glb","covers/ironroad.webp","covers/ironroad-model.webp","ironveil.html","artifacts/ironveil.glb","covers/ironveil.webp","covers/ironveil-model.webp","sunspire.html","artifacts/sunspire.glb","covers/sunspire.webp","covers/sunspire-model.webp","starvault.html","artifacts/starvault.glb","lantern.html","artifacts/lantern.glb","covers/lantern.webp","covers/lantern-model.webp","wreckforge.html","artifacts/wreckforge.glb","covers/wreckforge.webp","covers/wreckforge-model.webp","apexgt.html","artifacts/apexgt.glb","covers/apexgt.webp","covers/apexgt-model.webp","apexgt/props.glb","apexgt/tex/road_diff.webp","apexgt/tex/twilight.hdr","apexgt/tex/trees.webp"]){
  let fetched="";
  const res=await serveSite(new Request("https://arcade.botbento.com/"+path+"?lantern=code"),games,async url=>{
    fetched=String(url);return new Response("preview");
  });
  assert.equal(res.status,200);
  assert.equal(fetched,"https://djasha.github.io/botbento-arcade/"+path);
 }
 assert.equal(matchCourse("/v1/race/lantern/standard/"+"3".repeat(32),games,["standard"]),null);
});
test("a shareable puzzle needs no progress, save data or outside scripts",()=>{
 for(const layout of [opening,grow(1,5,199),grow(0,6,16)]){
  const link=publicLink(layout),url=new URL(link);
  assert.equal(forkLink({...layout,progress:12,score:80}),"https://app.botbento.com/projects/arcade-lantern/fork?edition="+encode(layout));
  assert.equal(url.pathname,"/lantern.html");
  assert.equal(encode(readCode(link)),encode(layout));
  assert.deepEqual([...url.searchParams.keys()],["lantern"]);
  assert.equal(readCode(link.replace("arcade.botbento.com","example.org")),null);
  assert.equal(readCode("bad"),null);
  const js='console.log("test");'.repeat(8);
  const page=documentFor(layout,js);
  assert(page.includes('data-puzzle="'+encode(layout)+'"'));
  assert(!page.includes("script src"));
  assert.throws(()=>documentFor(layout,js+"</script>"));
 }
});
