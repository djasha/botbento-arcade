import test from "node:test";
import assert from "node:assert/strict";
import { createRace, length } from "./race.js";

const dt=1/60;
test("magnetic lock coasts to the next lane, airbrake overrides boost",()=>{
  const a=createRace(),b=createRace();
  for(let i=0;i<110;i++){
    const input={x:i<14?1:0,action:true,alt:i>=14};
    for(const sim of [a,b])sim.update(dt,input);
    assert.deepEqual(a.inspect(),b.inspect());
  }
  const s=a.inspect();
  assert.ok(Math.abs(s.x-6)<.02);
  assert.ok(s.speed<19 && s.drifting && !s.boosting);
});

test("rings recharge plasma, chain up to six and a missed ring resets the chain",()=>{
  const race=createRace();
  for(let i=1;i<=7;i++){
    while(race.inspect().next<i){
      const {target,x,vx}=race.inspect();
      const delta=target-x-vx*.1;
      race.update(dt,{x:Math.abs(delta)>.5?Math.sign(delta):0});
    }
    const state=race.inspect();
    assert.equal(state.combo,Math.min(6,i));
    assert.equal(state.bonus,150*(i===7?27:i*(i+1)/2));
    assert.equal(state.charge,Math.min(100,60+22*i));
  }
  while(race.inspect().next<8)race.update(dt,{x:-1});
  assert.equal(race.inspect().combo,0);
  assert.equal(race.inspect().hits,7);
});

for(const timeout of [false,true])test((timeout?"timeout":"finish")+" fires once and reset restores the full race",()=>{
  const results=[];
  const race=createRace({finish:event=>results.push(event)});
  const initial=race.inspect();
  for(let i=0;i<6100;i++)race.update(dt,{alt:timeout,y:1});
  const s=race.inspect();
  assert.equal(s.d===length,!timeout);
  assert.equal(s.ticks===6000,timeout);
  assert.equal(results.length,1);
  assert.equal(results[0].score,race.status().score);
  // The centre lane chains across each completed pattern boundary.
  assert.equal(results[0].score,Math.floor(s.d)+150*(s.hits+(timeout?1:2))+60*Math.floor((6000-s.ticks)/60));
  race.reset();
  assert.deepEqual(race.inspect(),initial);
});
