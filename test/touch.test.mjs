import { createRace } from "../src/games/frostline/race.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { controls } from "../src/controls.js";
import { collection } from "../src/catalog.js";
import { createIonRace } from "../src/games/ionwake/race.js";

test("each game with a speed key has a matching touch pedal",()=>{
  for(const g of collection){
    const acceleration=g.controls.find(c=>c.keys.includes("↑"));
    assert.equal(g.throttle,acceleration?(acceleration.keys.includes("↓")?"both":"up"):undefined,g.id);
  }
});

test("touch acceleration equals holding W and releasing one thumb keeps steering",t=>{
  const pad=new EventTarget(),keyboard=new EventTarget();
  const old=globalThis.window;
  globalThis.window=keyboard;
  const controller=new AbortController();
  t.after(()=>{
    controller.abort();
    if(old===undefined)delete globalThis.window;
    else globalThis.window=old;
  });
  let button;
  pad.closest=()=>button;
  const c=controls({pad,playing:()=>true,overlay:()=>false,signal:controller.signal});
  const send=(target,type,props)=>target.dispatchEvent(Object.assign(new Event(type),props));
  const touch=(input,id)=>{
    button={dataset:{input},setPointerCapture(value){assert.equal(value,id)}};
    send(pad,"pointerdown",{button:0,pointerId:id});
  };
  touch("up",1);
  const touchRace=createIonRace(),keyRace=createIonRace();
  for(let i=0;i<90;i++)touchRace.update(1/60,c.sample());
  touch("right",2);
  assert.equal(c.sample().x,1);
  send(pad,"pointerup",{pointerId:1});
  const steer=c.sample();
  assert.equal(steer.y,0);
  assert.equal(steer.x,1);
  send(pad,"pointercancel",{pointerId:2});
  send(keyboard,"keydown",{code:"KeyW"});
  for(let i=0;i<90;i++)keyRace.update(1/60,c.sample());
  assert.deepEqual(touchRace.inspect(),keyRace.inspect());
  assert.ok(touchRace.inspect().speed>105);
  c.clear();
  const frost=createRace();
  touch("up",3);
  touch("left",4);
  touch("action",5);
  frost.update(1/60,c.sample());
  assert.ok(frost.inspect().boosting && frost.inspect().vx<0);
  send(pad,"pointerup",{pointerId:5});
  send(pad,"pointercancel",{pointerId:4});
  touch("right",6);
  touch("alt",7);
  frost.update(1/60,c.sample());
  assert.ok(frost.inspect().drifting && frost.inspect().vx>0);
  assert.equal(frost.inspect().boosting,false);
  c.clear();
  assert.equal(c.sample().y,0);
});
