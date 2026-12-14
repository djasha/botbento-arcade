import test from "node:test";
import assert from "node:assert/strict";
import {collection, levels} from "../src/catalog.js";
import {companion, practice, practiceResult, catchUpLimit} from "../src/practice.js";
import {MAX_TICKS} from "../src/replay.js";
import {createFeed, parse, status, choose} from "../src/watch-playback.js";
import {checkReplay} from "../src/verify-run.js";

for (const {id} of collection) for (const difficulty of levels) {
  test(id+" "+difficulty+" synchronizes Bento, a late viewer and an independent replay",()=>{
    const host = practice(id,difficulty,3000);
    const viewer = practice(id,difficulty,-17000);
    const feed = createFeed(id,difficulty);
    assert.equal(host.advance(2999).finished,false);
    assert.equal(host.ticks,0);
    host.advance(4000);
    assert.equal(host.ticks,60);
    host.advance(3010); host.advance(NaN);
    assert.equal(host.ticks,60);
    viewer.follow(feed,0);
    assert.equal(viewer.ticks,catchUpLimit);
    for (let i=0; i<12; i++) viewer.follow(feed,1000);
    for (let i=0; i<12; i++) host.advance(21000);
    assert.equal(viewer.ticks,host.ticks);
    assert.deepEqual(viewer.advance(1000),host.advance(21000));
    const elapsed = MAX_TICKS * 1000 / 60 + 10;
    for (let i=0; i<=MAX_TICKS/catchUpLimit; i++) {
      viewer.follow(feed,elapsed);
      host.advance(elapsed);
    }
    const result = host.advance(elapsed);
    const run = feed.runs.get(companion).log;
    assert.ok(result.finished);
    assert.deepEqual(viewer.advance(elapsed),result);
    assert.equal(run.ticks,host.ticks);
    assert.deepEqual(feed.results.get(companion),{score:result.score});
    assert.equal(checkReplay(run).score,result.score);
    assert.equal(feed.runs.size,1);
    const stamp=feed.runs.get(companion);
    viewer.follow(feed,elapsed+600);
    assert.equal(feed.runs.get(companion),stamp);
  });
}

test("only a local practice driver supplies the bot's controls and result",()=>{
  const wire=m=>parse(JSON.stringify(m));
  const feed=createFeed("ionwake","standard");
  assert.equal(wire({type:"view",number:companion,run:{ticks:2}}),null);
  assert.equal(wire({type:"finish",number:companion,score:758}),null);
  assert.equal(feed.view(companion,{}),"invalid");
  const m=wire({type:"roster",host:1,players:[1,2,3,4,companion],practice:true});
  assert.deepEqual(m.players,[1,2,3,4]);
  assert.equal(m.practice,true);
  assert.equal(choose({picked:companion,roster:m.players,host:m.host,feed}),1);
  assert.equal(choose({picked:companion,roster:[...m.players,companion],host:m.host,feed}),companion);
  assert.equal(wire({type:"roster",host:1,players:[1],practice:"yes"}).practice,undefined);
  assert.equal(status({phase:"drained",practice:true,result:{score:74}}).title,"Practice finish");
  assert.equal(status({phase:"drained",result:{score:74}}).title,"Verified finish");
});

test("practice compares only a verified human finish and never ranks the bot",()=>{
  const bot={score:740,finished:true};
  assert.match(practiceResult({done:true,score:741},bot),/You beat Bento/);
  assert.match(practiceResult({done:true,score:740},bot),/Tied/);
  assert.match(practiceResult({done:true,score:739},bot),/Bento won/);
  assert.equal(practiceResult({invalid:true,score:741},bot),"Bento finished · 740");
  assert.equal(practiceResult(undefined,bot),"Bento finished · 740");
  assert.throws(()=>practice("ionwake","standard",NaN));
});
