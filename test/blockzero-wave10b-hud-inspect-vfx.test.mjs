import test from "node:test";
import assert from "node:assert/strict";
import { Euler, Matrix4, PerspectiveCamera, Scene, Vector3 } from "three";
import { createInput } from "../src/games/blockzero/input.js";
import { createViewmodel } from "../src/games/blockzero/viewmodel.js";
import { createEffects } from "../src/games/blockzero/effects.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { createFeed, recap } from "../src/games/blockzero/feed.js";
import { deathDetails, radar } from "../src/games/blockzero/hud.js";
import { BTN, createMatch } from "../src/games/blockzero/sim.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { WEAPONS } from "../src/games/blockzero/weapons.js";

function hands(t) {
  const camera=new PerspectiveCamera(65,16/9,.01,100);
  camera.sunDir=new Vector3(0,1,0);
  const model=createViewmodel({sunDir:camera.sunDir,sunColor:[1,1,1]});
  t.after(()=>model.dispose());
  model.equip([{id:"bx14",build:{}},{id:"m9",build:{}}]);
  const view={gun:"bx14",visible:true,grounded:true,ads:0,reload:0,sprint:0,speed:0,slide:0,
    swap:0,throwing:0,melee:0,mantle:0,blocked:0,lookX:0,lookY:0,shade:1,indoor:0,mag:30,strafe:0,time:0};
  const step=(n=1)=>{for(let i=0;i<n;i++) model.update(.05,view,camera);};
  step();
  return {model,step,view,camera};
}

test("I requests one local inspection and the two rolls return to the grip after 2.6 s",t=>{
  const win=new EventTarget(),doc=Object.assign(new EventTarget(),{defaultView:win});
  const element=Object.assign(new EventTarget(),{ownerDocument:doc});
  const input=createInput({element});
  t.after(()=>input.dispose());
  const {model,step}=hands(t);
  const key=repeat=>win.dispatchEvent(Object.assign(new Event("keydown"),{code:"KeyI",repeat}));
  key(false);
  const cmd=input.sample(.01);
  assert.equal(cmd.inspect,true);
  assert.equal(cmd.buttons,0);
  model.inspect({alive:true},cmd);
  key(true);
  assert.equal(input.sample(.01).inspect,false);
  const root=model.gun.root, initial=root.position.clone();
  step(13);
  assert.ok(new Euler().setFromQuaternion(root.quaternion,"YXZ").z>0 && root.position.y>initial.y);
  step(23);
  assert.ok(new Euler().setFromQuaternion(root.quaternion,"YXZ").z<0);
  step(15);
  assert.ok(model.inspecting);
  step();
  assert.ok(!model.inspecting);
  assert.ok(initial.distanceTo(root.position)<.001);
  input.clear(); key(false); input.spawn(0);
  assert.equal(input.sample(.01).inspect,false,"a request during spectating cannot carry into respawn");
});

test("fire, ADS, reload, sprint, weapon changes and death interrupt before the next draw",t=>{
  const {model,step,view}=hands(t), p={alive:true};
  for(const cmd of [{buttons:BTN.fire},{buttons:BTN.ads},{buttons:BTN.reload},{buttons:BTN.sprint},{slot:1}]) {
    model.inspect(p,{inspect:true}); step(10);
    assert.ok(model.inspecting);
    model.inspect(p,cmd); step();
    assert.ok(!model.inspecting && Math.abs(model.gun.root.rotation.y)<.001);
  }
  for (const state of [{alive:false},{firing:.1},{reloading:true},{ads:.2},{knife:true},{ride:{}}]) {
    model.inspect({...p,...state},{inspect:true});
    assert.equal(model.inspecting,false);
  }
  model.inspect(p,{inspect:true}); step(10); model.fire();
  assert.equal(model.inspecting,false);
  model.inspect(p,{inspect:true}); step(10); view.gun="m9"; step();
  assert.equal(model.inspecting,false);
});

test("both inspection poses keep the weapon in frame from portrait to widescreen",t=>{
  const {model,step,view,camera}=hands(t), point=new Vector3();
  for (const id of Object.keys(WEAPONS)) {
    model.equip([{id,build:{}}]); view.gun=id;
    for (const aspect of [390/844,1440/900,1920/1080]) {
      camera.aspect=aspect; step();
      model.inspect({alive:true},{inspect:true});
      for (const frames of [13,23]) {
        step(frames);
        model.scene.updateMatrixWorld();
        model.camera.updateMatrixWorld();
        let edge=0;
        model.gun.root.traverseVisible(mesh=>{
          const a=mesh.geometry?.attributes.position;
          if (!a) return;
          for (let i=0;i<a.count;i++) {
            point.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld).project(model.camera);
            edge=Math.max(edge,Math.abs(point.x),Math.abs(point.y));
          }
        });
        assert.ok(edge>0 && edge<1,`${id} at aspect ${aspect} projects to ${edge}`);
      }
      model.inspect({alive:true},{buttons:BTN.ads});
    }
  }
});

test("death recap freezes range, name and the fatal weapon even when the attacker moves",()=>{
  const p={x:3,y:0,z:4}, k={name:"Atlas",x:0,y:0,z:0};
  const shot=recap({weapon:"longbow",far:33.9,head:true},k,p);
  k.name="Changed";k.x=50;
  assert.equal(shot.name,"Atlas");
  assert.deepEqual(deathDetails(shot),{name:"Longbow",badge:"Headshot",range:"34m",color:"#ffdc68"});
  const grenade=recap({weapon:"gl40",zone:"head"},{...k,x:0},p);
  assert.deepEqual(deathDetails(grenade),{name:"Valkyrie GL-40",badge:"Explosive",range:"5m",color:"#ffb84a"});
  assert.equal(deathDetails({weapon:"melee"}).badge,"Melee");
  assert.equal(deathDetails({weapon:"bx14",zone:"upper"}).badge,"Upper body");
  assert.equal(deathDetails({weapon:"m9",zone:"lower"}).badge,"Lower body");
  assert.equal(deathDetails(recap({weapon:"gas",self:true},p,p)).range,"");
});

test("squad UAV, heading, vehicles and shrinking safe zone reach the same radar frame",()=>{
  const world=mapWorld("neorebirth"), match=createMatch({world,mode:"resurgence",squadSize:4});
  const [p,mate]=match.list;
  mate.uav=12;mate.yaw=1.25;
  const theatre={viewer:p.id,match,actors:new Map(),hands:{},ear:{...p,yaw:.42},project:()=>false,
    fx:{support(on){assert.equal(on,true);}}};
  const hud={el:{clientWidth:800,clientHeight:600},update(){}};
  const feed=createFeed({theatre,hud,manifest:world.manifest,settings:{crosshair:"gold"}});
  match.ring.radius=18;
  feed.update(.1,{camera:{fov:90}});
  const v=feed.view,r=v.radar;
  assert.equal(r.zone.r,18);
  assert.equal(r.side,p.team);
  assert.equal(r.vehicles.length,3);
  assert.equal(r.yaw,.42);
  assert.equal(r.allies[0].yaw,1.25);
  assert.equal(v.uav,12);
  assert.equal(v.crosshair,"gold");
  match.ring.radius=0;
  feed.update(.1,{camera:{fov:90}});
  assert.equal(r.zone.r,0);
  feed.dispose();
});

test("Hardpoint keeps its marker while the reticle tracks weapon range, allies and inspection",()=>{
  const world=mapWorld("testsite"),match=createMatch({world,mode:"hardpoint"});
  const p=match.list[0],foe=match.list.find(q=>match.enemies(p,q));
  const theatre={viewer:p.id,match,actors:new Map(),ear:p,hands:{},project:()=>false,fx:{support(){}}};
  const hud={el:{clientWidth:800,clientHeight:600},update(){}},settings={crosshair:"mint"};
  const feed=createFeed({theatre,hud,manifest:world.manifest,settings});
  const tick=()=>feed.update(.1,{camera:{fov:85}});
  // A clear firing lane above the map, with a real collision and hit trace.
  Object.assign(p,{x:0,y:100,z:0,pitch:0,yaw:0});
  Object.assign(foe,{x:0,y:100,z:-5});
  tick();
  assert.ok(feed.view.zone && !feed.view.radar.battle);
  assert.equal(feed.view.onTarget,"enemy");
  const spread=feed.view.spread;
  p.bloom=2;foe.z=-p.guns[p.gun].stats.falloff[1]-1;tick();
  assert.ok(feed.view.spread>spread);
  assert.equal(feed.view.onTarget,null);
  foe.z=-5;foe.team=p.team;tick();
  assert.equal(feed.view.onTarget,"ally");
  theatre.hands.inspecting=true;tick();
  assert.equal(feed.view.crosshair,"off");
  theatre.hands.inspecting=false;tick();
  assert.equal(feed.view.crosshair,"mint");
  settings.crosshair="off";tick();
  assert.equal(feed.view.crosshair,"off");
  feed.dispose();
});

test("radar projects the ring and truck together, pins a distant helicopter and omits wrecks",t=>{
  // Record canvas paths at the current translated/rotated origin.
  class Path { constructor(data){this.data=data;} moveTo(){} lineTo(){} }
  const saved=globalThis.Path2D;
  globalThis.Path2D=Path;
  t.after(()=>{if(saved) globalThis.Path2D=saved;else delete globalThis.Path2D;});
  const stack=[],vehicles=[],arcs=[];
  let matrix=new Matrix4(),outside=false;
  const ctx={
    createRadialGradient:()=>({addColorStop(){}}),clearRect(){},setTransform(){},
    beginPath(){},moveTo(){},lineTo(){},closePath(){},rect(){},stroke(){},
    save(){stack.push(matrix.clone());},restore(){matrix=stack.pop();},
    translate(x,y){matrix.multiply(new Matrix4().makeTranslation(x,y,0));},
    rotate(a){matrix.multiply(new Matrix4().makeRotationZ(a));},
    scale(x,y){matrix.scale(new Vector3(x,y,1));},
    arc(x,y,r){arcs.push([new Vector3(x,y,0).applyMatrix4(matrix),r]);},
    fill(path){
      if(path==="evenodd") outside=true;
      if(path instanceof Path) vehicles.push([path.data,this.fillStyle,new Vector3().applyMatrix4(matrix)]);
    },
  };
  const draw=radar({getContext:()=>ctx});
  const truck={x:14,z:20,hp:1,team:0},heli={x:10,z:120,air:true,hp:1,team:2};
  draw({x:10,z:20,scale:4,yaw:Math.PI/2,battle:true,side:0,walls:[],allies:[],enemies:[],
    zone:{x:14,z:20,r:9},vehicles:[truck,heli,{...heli,z:12,team:null},{...truck,hp:0}]},0,true,1);
  assert.equal(vehicles.length,3);
  assert.notEqual(vehicles[0][0],vehicles[1][0]);
  assert.deepEqual(vehicles.map(v=>v[1]),["#4fe9da","#ff3658","#99afc1"]);
  assert.ok(vehicles[0][2].distanceTo(new Vector3(160,180,0))<1e-6);
  assert.ok(vehicles[1][2].distanceTo(new Vector3(32,160,0))<1e-6);
  assert.ok(outside && arcs.some(([p,r])=>r===45 && p.distanceTo(vehicles[0][2])<1e-6));
});

test("orbital warning occupies the last 1.1s, becomes a fading dome and clears with the UAV",()=>{
  const scene=new Scene(),fx=createEffects({scene,rig:lightRig(),collision:{ground:()=>2}});
  const rings=scene.getObjectByName("Orbital"),drone=scene.getObjectByName("UAV");
  const strike={x:4,z:7,fuse:1.11}, frame={strikes:[strike]};
  fx.support(true,{x:0,y:2,z:0});
  assert.ok(drone.visible && drone.position.y>=20);
  fx.update(.02,frame);
  const start=drone.position.clone();
  assert.equal(rings.visible,false);
  strike.fuse=1.1;fx.update(.01,frame);
  const phase=rings.geometry.attributes.phase;
  assert.equal(phase.getX(0),-1);
  assert.equal(rings.count,1);
  assert.ok(drone.position.distanceTo(start)>0);
  fx.support(false,{});
  assert.equal(drone.visible,false);
  const pos=new Vector3().setFromMatrixPosition(new Matrix4().fromArray(rings.instanceMatrix.array));
  assert.ok(pos.distanceTo(new Vector3(4,2.045,7))<.001);
  fx.explode(4,2,7,2.1,true);fx.update(.1);
  assert.ok(phase.getX(0)>0 && rings.visible);
  fx.update(.7);
  assert.equal(rings.visible,false);
  fx.update(.01,frame);
  fx.clear();
  assert.ok(!rings.visible && !drone.visible);
  fx.dispose();assert.equal(scene.children.length,0);
});
