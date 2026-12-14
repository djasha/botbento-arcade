import { test } from "node:test";
import assert from "node:assert/strict";
import { createIonRace, gates, LENGTH, WIDTH } from "./race.js";
import { createRival } from "../../rival.js";
import { MAX_TICKS } from "../../replay.js";
import { checkReplay } from "../../verify-run.js";

const step=1/60;
test("when both cross on the same tick, rank uses the first nose over the line",()=>{
  for(const [remaining,other,rank] of [[.35,1.1,1],[1.1,.35,2]]){
    const {state:s,update}=createIonRace({});
    s.d=LENGTH-remaining;s.speed=100;s.next=gates.length;
    s.rivals.length=1;
    Object.assign(s.rivals[0],{d:LENGTH-other,speed:100,x:-12});
    update(step,{});
    assert.ok(s.done && s.rivals[0].end);
    assert.equal(s.rank,rank);
    assert.ok(s.time<step);
  }
});
test("a craft steering out of a gate is scored at the instant of crossing",()=>{
  const {state:s,update,level}=createIonRace({});
  s.rivals.length=0;s.d=gates[0].d-.02;s.x=gates[0].gold+level.gold-.1;s.vx=27;
  update(step,{x:1});
  assert.ok(s.x>gates[0].gold+level.gold);
  assert.equal(s.gold,1);
});
test("all 24 openings remain possible with digital steering at 142 m/s",()=>{
  let last=0,b=0,g=0;
  assert.equal(gates.length,24);
  for(const {d,blue,gold} of gates){
    assert.ok(d-last>=210 && d-last<=290);
    assert.ok(Math.abs(blue-gold)>=13);
    assert.ok(Math.abs(blue)<=9 && Math.abs(gold)<=16);
    assert.ok(Math.abs(blue-b)<=9 && Math.abs(gold-g)<=26);
    assert.ok(Math.abs(g-gold)/27+.28 < (d-last)/142);
    b=blue;g=gold;last=d;
  }
  assert.ok(LENGTH-last>=150);
});
test("a crossover pays twice and blue preserves charge but resets the multiplier",()=>{
  const {state:s,update}=createIonRace();
  function pass(i,route) {
    const g=gates[i];s.d=g.d-.05;s.x=g[route];const old=s.bonus;
    update(step,{});return s.bonus-old;
  }
  s.rivals.length=0;
  assert.equal(pass(0,"gold"),400);
  assert.equal(pass(1,"gold"),800);
  assert.equal(pass(2,"gold"),1200);
  assert.equal(pass(3,"gold"),1600);
  assert.equal(pass(4,"gold"),4000);
  assert.equal(pass(5,"gold"),2000);
  assert.equal(s.chain,5);
  s.charge=44;
  assert.equal(pass(6,"blue"),250);
  assert.ok(s.charge>=77 && s.charge<78);
  assert.equal(s.chain,0);
  assert.equal(pass(7,"gold"),400);
});
test("full brake, wall contact and held boost cannot strand a pilot or finish twice",()=>{
  const ended=[],sim=createIonRace({finish:result=>ended.push(result)});
  for(let i=0;i<MAX_TICKS;i++){
    sim.update(step,{x:i%240>120?-1:1,alt:true,action:true});
    assert.ok(Math.abs(sim.state.x)<=WIDTH);
    assert.equal(sim.state.boosting,false);
  }
  assert.equal(ended.length,1);assert.equal(ended[0].score,sim.status().score);
  assert.equal(sim.status().progress,1);
  sim.reset();assert.equal(sim.status().score,0);assert.equal(sim.state.next,0);
});
test("the three pace pilots finish with increasingly competitive scores",()=>{
  let previous=0;
  for(const difficulty of ["relaxed","standard","expert"]){
    const rival=createRival("ionwake",difficulty);
    for(let i=0;!rival.snapshot().finished&&i<MAX_TICKS;i++)rival.step();
    const result=checkReplay(rival.exportReplay());
    assert.equal(result.status.progress,1);assert.ok(result.score>previous);
    previous=result.score;
  }
});
