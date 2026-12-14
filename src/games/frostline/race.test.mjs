import test from "node:test";
import assert from "node:assert/strict";
import { createRace, length } from "./race.js";

const dt=1/60;
function steer(race){
  const s=race.inspect(), aim=s.target-s.x-.11*s.vx;
  race.update(dt,{x:Math.abs(aim)>.3?Math.sign(aim):0, y:1, action:true});
}

test("threading five gates stacks to 5×, launches and earns airborne points",()=>{
  const race=createRace();
  for(let i=0;i<1000 && race.inspect().next<6;i++) steer(race);
  const s=race.inspect();
  assert.equal(s.hits,6);
  assert.equal(s.combo,5);
  assert.equal(s.bonus,4000);
  assert.ok(s.air>60);
  assert.equal(race.status().score,Math.floor(s.d)+4000+5*s.air);
  for(let i=0;i<300 && race.inspect().next===6;i++) race.update(dt,{x:1});
  assert.equal(race.inspect().next,7);
  assert.equal(race.inspect().combo,0);
});

test("deterministic descent, one finish, exact restart and brake timeout",()=>{
  const results=[];
  const race=createRace({finish:r=>results.push(r)});
  const initial=race.inspect();
  for(let run=0;run<2;run++){
    for(let i=0;i<6001;i++) steer(race);
    assert.equal(results.length,run+1);
    assert.equal(results[run].score,race.status().score);
    assert.equal(race.inspect().d,length);
    race.reset();
    assert.deepEqual(race.inspect(),initial);
  }
  assert.deepEqual(results[0],results[1]);
  for(let i=0;i<5999;i++) race.update(dt,{alt:true});
  assert.equal(results.length,2);
  race.update(dt,{alt:true});
  assert.equal(results[2].title,"Time’s up");
  assert.ok(race.status().progress<1);
  assert.equal(results[2].score,race.status().score);
});
