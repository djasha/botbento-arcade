import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { exportAsset } from "../../../scripts/pack.mjs";
import { createAsset, createGame } from "./index.js";
import { meta } from "./meta.js";

function checkModel(root){
  let triangles=0;
  const v=new T.Vector3();
  root.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const {index,attributes:{position,normal}}=mesh.geometry;
    assert.ok(index && index.count%3===0);
    assert.ok(index.array.every(i=>i<position.count));
    assert.ok(position.array.every(Number.isFinite));
    assert.equal(normal.count,position.count);
    for(let i=0;i<normal.count;i++) assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<.001);
    triangles+=index.count/3;
  });
  assert.ok(triangles>0);
  return triangles;
}

test("standalone Valkyrie Pod keeps indexed surfaces, unit normals and independent paint through GLB",async()=>{
  const a=createAsset(), b=createAsset("#011abc");
  assert.equal(b.getObjectByName("Livery").material.color.getHexString(),"011abc");
  b.getObjectByName("Livery").material.color.set(0);
  assert.equal(a.getObjectByName("Livery").material.color.getHexString(),meta.accent.slice(1));
  const {bytes,geometry}=await exportAsset("starvault");
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,"");
  assert.equal(checkModel(scene),checkModel(a));
  assert.equal(checkModel(scene),geometry.triangles);
  assert.equal(scene.getObjectByName("Livery").material.color.getHexString(),meta.accent.slice(1));
});

test("resize and repeat disposal leave no owned scene resources",()=>{
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(56,1,.08,1800);
  const other=new T.Group();
  scene.add(other);
  const game=createGame({scene,camera,quality:"low",reducedMotion:true});
  const resources=new Set();
  scene.traverse(o=>{
    if(o.geometry) resources.add(o.geometry);
    if(o.material) resources.add(o.material);
    if(o.isInstancedMesh) resources.add(o);
  });
  for(const r of resources) r.addEventListener("dispose",()=>assert.ok(resources.delete(r)));
  for(const aspect of [.46,2.15,1.6]){
    camera.aspect=aspect;
    game.update(1/60,{x:1,action:true});
    game.render(1/60,"play");
    camera.updateMatrixWorld();
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    const p=scene.getObjectByName("Valkyrie Pod").position.clone().project(camera);
    assert.ok(Math.abs(p.x)<.9 && Math.abs(p.y)<.9);
  }
  game.dispose();
  game.dispose();
  assert.equal(resources.size,0);
  assert.deepEqual(scene.children,[other]);
  assert.equal(scene.fog,null);
});

test("stabilizers stay on screen through lane changes and bends",()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(56,1,.08,1800);
  const game=createGame({scene,camera,quality:"low"});
  const pod=scene.getObjectByName("Valkyrie Pod"),p=new T.Vector3();
  const blades=pod.children.filter(o=>o.name==="Stabilizer" || o.name==="Fin");
  assert.equal(blades.length,4);
  for(const aspect of [.42,2.15,1.6]){
    camera.aspect=aspect;
    game.reset();
    while(!game.inspect().ended){
      const s=game.inspect(),delta=s.target-s.x-s.vx*.1;
      game.update(1/60,{action:true,x:Math.abs(delta)>.5?Math.sign(delta):0});
      if(s.ticks%12)continue;
      game.render(1/60,"play");
      camera.updateMatrixWorld();
      pod.updateMatrixWorld();
      for(const blade of blades){
        const vertices=blade.geometry.attributes.position;
        for(let i=0;i<vertices.count;i++){
          p.fromBufferAttribute(vertices,i).applyMatrix4(blade.matrixWorld).project(camera);
          assert.ok(Math.abs(p.x)<1 && Math.abs(p.y)<1,"aspect "+aspect+" at "+s.d);
        }
      }
    }
    assert.equal(game.inspect().hits,36);
  }
  game.dispose();
});
