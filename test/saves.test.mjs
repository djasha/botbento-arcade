import assert from "node:assert/strict";
import { test } from "node:test";
import { checkpoints } from "../src/checkpoint.js";
import { collection, levels, readLink } from "../src/catalog.js";
import { createRival } from "../src/rival.js";
import { checkReplay, createSimulation } from "../src/verify-run.js";
import { playback } from "../src/replay.js";
import { arcadeService, connect, fromInvite, randomId, standings } from "../src/online.js";

test("tied racers see a shared place with identical results in either arrival order",()=>{
  const row={score:1274,done:true};
  const results=new Map([[2,row],[1,row]]);
  assert.equal(standings(results,[1,2],2),"Tied for #1 · P1 1,274 / P2 1,274");
  assert.equal(standings(results,[1,2],1),standings(new Map([...results].reverse()),[1,2],2));
  results.set(3,{score:1820,done:true});
  assert.match(standings(results,[1,2,3],2),/^Tied for #2/);
  assert.match(standings(results,[1,2,3],3),/^You placed #1/);
  assert.match(standings(results,[1,2,3,4],1),/^Waiting/);
  results.set(4,{invalid:true});
  assert.equal(standings(results,[1,2,3,4],2),"Tied for #2 · P3 1,820 / P1 1,274 / P2 1,274");
  assert.equal(standings(results,[1,2,3,4],4),"This run could not be verified in the room.");
  assert.equal(standings(results,[1,2,3,4,5],1).startsWith("Waiting"),true);
});

function memory() {
  const data=new Map();
  return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}

for(const game of collection){
  test(game.title+" restores a partial playthrough and verifies a separate personal best at every difficulty",()=>{
    const store=memory();
    for(const difficulty of levels){
      const edition={game,difficulty,accent:game.accent};
      const bot=createRival(game.id,difficulty);
      const slots=checkpoints(store,edition);
      assert.equal(slots.resume(),null);
      for(let i=0;i<185;i++)bot.step();
      const log=bot.exportReplay();
      assert.equal(slots.save(log,true),"saved");
      assert.equal(slots.remember(log,10000),false);
      const restored=checkpoints(store,edition).resume();
      assert.deepEqual(restored.log,log);
      assert.equal(restored.bot,true);
      assert.equal(restored.score,bot.snapshot().score);
      const sim=createSimulation(restored.log,()=>assert.fail("An unfinished save fired the end callback"));
      playback(restored.log,sim);
      assert.deepEqual(sim.status(),checkReplay(log,{finished:false}).status);
      while(!bot.snapshot().finished)bot.step();
      const run=bot.exportReplay(),score=bot.snapshot().score;
      assert.equal(slots.remember(run,score+1),false);
      assert.ok(slots.remember(run,score));
      assert.equal(slots.save(run),"saved");
      assert.equal(slots.resume(),null);
      assert.equal(slots.clear(),"saved");
      assert.deepEqual(checkpoints(store,edition).top(),{log:run,score});
    }
    assert.equal(store.data.size,3);
  });
}

test("a stale game tab cannot erase or overwrite a more recent save",()=>{
  const store=memory(),edition=readLink("?game=skyloom");
  const first=checkpoints(store,edition),second=checkpoints(store,edition);
  const bot=createRival("skyloom");
  bot.step();
  const old=bot.exportReplay();
  bot.step();
  const recent=bot.exportReplay();
  assert.equal(second.save(recent),"saved");
  assert.equal(first.save(old),"changed");
  assert.equal(first.clear(),"changed");
  assert.deepEqual(checkpoints(store,edition).resume().log,recent);
  assert.equal(checkpoints(store,{...edition,accent:"#c0ffee"}).resume(),null);
  assert.equal(checkpoints(store,{...edition,difficulty:"expert"}).resume(),null);
  assert.equal(checkpoints(store,readLink("?game=coastline")).resume(),null);
});

test("unavailable or corrupted storage never blocks the opening screen",()=>{
  const edition=readLink("?game=skyloom"),store=memory();
  const bot=createRival("skyloom");bot.step();
  const invalid={getItem(){throw new Error("unavailable")}};
  for(const unavailable of [invalid,null]){
    const slot=checkpoints(unavailable,edition);
    assert.equal(slot.resume(),null);
    assert.equal(slot.clear(),"unavailable");
    assert.equal(slot.save(bot.exportReplay()),"unavailable");
    assert.equal(slot.top(),null);
  }
  const slots=checkpoints(store,edition);
  slots.save(bot.exportReplay());
  const [key]=store.data.keys();
  for(const v of ["{","a".repeat(80000),'{"run":{"score":1337}}']){
    store.setItem(key,v);
    assert.equal(checkpoints(store,edition).resume(),null);
  }
});

test("a fork is offline by default, invites are fragments and publishing requires a persistent, scoped deletion key",async t=>{
  const edition=readLink("?game=skyloom"),store=memory();
  assert.equal(arcadeService("https://fork.example.org"),null);
  assert.equal(arcadeService("https://fork.example.org","http://insecure.example.org"),null);
  const base=arcadeService("https://fork.example.org","https://board.example.org");
  assert.equal(base,"https://board.example.org");
  const token=randomId();
  assert.equal(fromInvite("#race="+token),token);
  for(const bad of ["?race="+token,"#race=/other","#race="+token+"&extra","#not="+token])assert.equal(fromInvite(bad),null);
  const calls=[];
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old});
  globalThis.fetch=async(url,request)=>{
    const data=request.body&&JSON.parse(request.body);
    calls.push({url,request,data});
    return Response.json({rows:[],name:"Green Pilot",removed:request.method==="DELETE"});
  };
  const api=connect(edition,store,base);
  assert.equal(api.canRemove(),false);
  assert.equal(api.name(),null);
  await api.read();
  assert.equal(store.data.size,0);
  assert.equal(calls[0].data,undefined);
  const bot=createRival("skyloom");
  while(!bot.snapshot().finished)bot.step();
  const log=bot.exportReplay();
  await assert.rejects(connect(edition,null,base).submit(log),/site storage/);
  await assert.rejects(connect({...edition,difficulty:"expert"},store,base).submit(log));
  assert.equal(calls.length,1);
  await api.submit(log);
  assert.equal(calls[1].request.credentials,"omit");
  assert.equal(calls[1].url,"https://board.example.org/v1/board/skyloom/standard");
  assert.deepEqual(Object.keys(calls[1].data).sort(),["key","run"]);
  assert.equal(api.canRemove(),true);
  assert.equal(api.name(),"Green Pilot");
  assert.equal(connect({...edition,difficulty:"expert"},store,base).canRemove(),false);
  await api.remove();
  assert.equal(calls[2].data.key,calls[1].data.key);
  assert.equal(api.canRemove(),false);
  assert.equal(store.data.size,0);
});
