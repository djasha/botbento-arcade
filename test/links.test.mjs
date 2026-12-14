import test from 'node:test';
import assert from 'node:assert/strict';
import {collection,readLink,playLink,best,choicePrompt,levels,editionCode,forkLink} from '../src/catalog.js';
test('a private race edition carries design settings only and always uses the catalog destination',()=>{
  for(const g of collection) for(const difficulty of levels){
    for(const accent of [g.accent,'#A4E1FF']){
      const selected={accent,difficulty,target:9999,token:'b'.repeat(32),score:78};
      const code=difficulty+'-'+accent.slice(1).toLowerCase();
      assert.equal(editionCode(selected),code);
      assert.equal(forkLink({...g,project:'https://example.org/'},selected),
        'https://app.botbento.com/projects/arcade-'+g.id+'/fork?edition='+code);
    }
  }
  for(const accent of ['#eeaa','#112233#race=ee','112233',null,{}])
    assert.throws(()=>editionCode({accent,difficulty:'standard'}));
  assert.throws(()=>forkLink({id:'unknown'},{accent:'#112233',difficulty:'standard'}));
  assert.throws(()=>editionCode({accent:'#112233',difficulty:'expert?beat=10'}));
});
test('each share link reopens the same game, palette, level and challenge',()=>{
  for(const g of collection){
    const selected={accent:'#1299ee',difficulty:'expert',target:1900};
    const path=playLink(g,selected);
    const link=readLink(new URL(path,'https://example.com/sub/').search);
    assert.deepEqual(link,{game:g,...selected});
    const rich=new URL(playLink(g,selected,true),'https://example.com/sub/');
    assert.equal(rich.pathname,'/sub/'+g.id+'.html');
    assert.deepEqual(readLink(rich.search,rich.pathname),link);
    assert.equal(readLink('?game=unknown',rich.pathname).game,g);
    assert.match(choicePrompt(g,selected,'https://example.com/sub/'),/sub\/artifacts\/manifest\.json/);
    assert.doesNotMatch(choicePrompt(g,selected,'https://example.com/sub/'),/arcade\.zip/);
  }
});
test('unknown worlds, levels, colours and scores stay out of the UI',()=>{
  assert.equal(readLink('?game=none').game,undefined);
  const g=collection[0];
  assert.deepEqual(readLink('?game='+g.id+'&level=other&paint=100%22&beat=-19'),{game:g,accent:g.accent,difficulty:'standard',target:0});
});
test('friends’ challenges do not update personal bests and levels stay independent',()=>{
  const entries=new Map(),storage={setItem:(k,v)=>entries.set(k,v),getItem:k=>entries.get(k)};
  assert.equal(best(storage,collection[0],'standard',45),45);
  assert.equal(best(storage,collection[0],'standard',12),45);
  assert.equal(best(storage,collection[1],'standard'),0);
  assert.equal(best(storage,collection[0],'expert'),0);
  assert.equal(best({getItem:()=>{throw Error()}},collection[0],'standard'),0);
});
