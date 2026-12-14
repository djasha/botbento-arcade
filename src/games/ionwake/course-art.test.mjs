import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createCourse } from "./course-art.js";
import { createIonRace, gates } from "./race.js";
import { channel } from "./sky.js";

test("both rendered openings share the simulation's scoring plane on every bend",()=>{
  const scene=new T.Scene();
  createCourse(scene,createIonRace().level,"low");
  scene.updateMatrixWorld(true);
  for(const {d,blue,gold} of gates){
    const group=scene.children.find(g=>g.position.z===-d&&g.position.x===channel(d));
    assert.ok(group,"missing gate at "+d);
    for(const offset of [blue,gold]){
      const p=group.localToWorld(new T.Vector3(offset,1.32,0));
      assert.ok(Math.abs(p.z+d)<.001,"early crossing at "+d);
      assert.ok(Math.abs(p.x-channel(d)-offset)<.001,"wrong line at "+d);
    }
  }
});
