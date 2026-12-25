import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { axle, SHINE, vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { rideReadout } from "../src/games/blockzero/hud.js";
import { flies, pads, titleOf } from "../src/games/blockzero/vehicles.js";
import { readVehicles, VEHICLE_BYTES } from "../src/games/blockzero/vehicle-wire.js";
import { decodeFrame, encodeFrame } from "../src/games/blockzero/netcode.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { BTN, createMatch, TICK } from "../src/games/blockzero/sim.js";
import * as wire from "../worker/fps-protocol.js";
import { FpsRoom } from "../worker/fps-room.js";

const read=name=>readFileSync(new URL("../public/blockzero/tex/"+name+".glb",import.meta.url));
const file=read("quadra"), json=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(()=>({name:"EXT_texture_webp",loadTexture:async()=>new T.Texture()}));
const decode=async(b=file)=>(await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),"")).scene;
const boxOf=o=>new T.Box3().setFromObject(o,true);
const WHEELS=["fl","fr","rl","rr"].map(c=>"quadra_wheel_"+c), MAPS=Object.keys(pads);
const idle={yaw:0,pitch:0,moveX:0,moveZ:0,buttons:0,slot:-1,streak:-1};
const quadraOf=m=>m.vehicles.find(v=>v.style==="quadra");
/** A match with one person at the wheel of the Quadra. */
const aboard=(id,seat=0)=>{
  const m=createMatch({world:mapWorld(id),roster:[0,1].map(n=>({id:n,team:n,bot:false,loadout:{primary:"bx14"}}))}), v=quadraOf(m), p=m.list[0];
  Object.assign(p,{x:v.x,y:v.y,z:v.z,shield:0,wait:0}); assert.ok(m.fleet.request(p,1));
  if(seat) assert.ok(m.fleet.request(p,seat+3)); assert.equal(p.seat,seat);
  return {m,v,p,run:(n,cmd)=>{ for(let i=0;i<n;i++) m.step({0:{...idle,...cmd}}); }};
};

test("quadra.glb is small, compressed, credited and has every node",()=>{
  assert.ok(file.length<=480*1024,file.length+" bytes");
  assert.ok(json.extensionsUsed.includes("EXT_meshopt_compression") && json.extensionsUsed.includes("EXT_texture_webp"));
  assert.ok(json.images.length>=4 && json.images.every(i=>i.mimeType==="image/webp"));
  assert.deepEqual(json.nodes.map(n=>n.name).sort(),["quadra_body","quadra_nitro",...WHEELS].sort());
  assert.ok(json.meshes.flatMap(m=>m.primitives).length<=20);
  const {extras}=json.nodes.find(n=>n.name==="quadra_body");
  assert.equal(extras.author,"kreanym"); assert.equal(extras.license,"CC-BY-4.0"); assert.match(extras.source,/^https:\/\/sketchfab\.com\//);
});

test("the car stands upright on its tyres, nose to -Z, at the size of the real one",async()=>{
  const art=await decode(), all=new T.Box3(); art.updateMatrixWorld(true);
  for(const name of ["quadra_body",...WHEELS]) all.union(boxOf(art.getObjectByName(name)));
  const size=all.getSize(new T.Vector3());
  assert.ok(size.x>=2 && size.x<=2.21,"width "+size.x); assert.ok(size.y>=1.14 && size.y<=1.35,"height "+size.y); assert.ok(size.z>=4.3 && size.z<=4.61,"length "+size.z);
  assert.ok(Math.abs(all.min.y)<.01 && Math.abs(all.min.x+all.max.x)<.02);
  const nitro=boxOf(art.getObjectByName("quadra_nitro")), body=boxOf(art.getObjectByName("quadra_body"));
  assert.ok(nitro.max.z>body.max.z && nitro.min.z>2,"the plumes leave the tail");
  assert.ok(nitro.min.x<-.2 && nitro.max.x>.2,"one plume on each side");
  for(const name of WHEELS) {
    const w=art.getObjectByName(name), b=boxOf(w), {hub}=w.userData;
    assert.ok(Math.abs(b.min.y)<.01,name+" on the road"); assert.ok(b.min.x>=all.min.x-1e-3 && b.max.x<=all.max.x+1e-3,name+" inside the wings");
    assert.equal(Math.sign(hub[0]),name.endsWith("l")?-1:1); assert.equal(Math.sign(hub[2]),name.includes("_f")?-1:1);
    assert.ok(Math.abs((b.min.y+b.max.y)/2-hub[1])<.005 && Math.abs((b.min.z+b.max.z)/2-hub[2])<.005,name+" is centred on its hub");
  }
});

const world=mapWorld("verdantnexus"), quiet={engine(){},clink(){},dust(){}};
const stage=async(sky=null,own=true,shared=true)=>{
  const art=own?await decode():null, scene=new T.Scene(), fleet=vehicleView(scene,sky,quiet,{ground:()=>0},"verdantnexus",shared?await decode(read("vehicles")):null,art);
  const all=createMatch({world,size:1}).vehicles, terzo=all[0], v=quadraOf({vehicles:all});
  Object.assign(terzo,{x:0,y:0,z:0,yaw:0,team:0}); Object.assign(v,{x:9,y:0,z:0,yaw:0,team:0});
  const step=(dt=1/60,time=0)=>fleet.update([terzo,v],null,dt,time,9);
  step(0); return {art,scene,fleet,v,step,terzo:fleet.models[0],car:fleet.models[1]};
};
const meshes=root=>{ const out=[]; root.traverse(o=>{ if(o.isMesh) out.push(o); }); return out; };

test("parked car batches the exact resting pose, then releases each wheel when it moves",async()=>{
  const {v,car,fleet,step}=await stage();
  const {parked,body,wheels}=car, joints=[body,...wheels];
  assert.ok(parked.visible && joints.every(j=>!j.visible));
  car.root.updateMatrixWorld(true);
  const original=new T.Box3();
  for (const j of joints) original.union(boxOf(j));
  const baked=boxOf(parked);
  for (const side of ["min","max"]) assert.ok(original[side].distanceTo(baked[side])<1e-5);
  assert.equal(parked.geometry.index.count,joints.reduce((sum,j)=>sum+j.children[0].geometry.index.count,0));
  v.roll=.1; step(); assert.ok(!parked.visible && joints.every(j=>j.visible));
  v.roll=0; step(); assert.ok(parked.visible);
  v.speed=5; step(); v.speed=0; step();
  assert.ok(!parked.visible && joints.every(j=>j.visible),"keep the wheels at their last angle");
  let freed=0; parked.geometry.addEventListener("dispose",()=>freed++);
  fleet.dispose(); assert.equal(freed,1);
});

test("tyre and rim of all four wheels spin as one about the hub, and only the front ones steer",async()=>{
  const {v,car,fleet,step}=await stage();
  assert.deepEqual(car.wheels.map(w=>w.name),WHEELS);
  const at=new T.Vector3();
  for(const w of car.wheels) {
    w.updateWorldMatrix(true,true); const back=w.matrixWorld.clone().invert(), flat=[];
    for(const o of meshes(w)) for(let i=0,p=o.geometry.attributes.position;i<p.count;i++) { at.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).applyMatrix4(back); flat.push([at.y,at.z]); }
    assert.ok(Math.hypot(...axle(flat))<.012,w.name+" runs true");
  }
  v.speed=8; for(let i=0;i<90;i++) { v.yaw+=.05; step(1/60,i/60); }
  for(const w of car.wheels) { assert.ok(w.rotation.x<-10); assert.ok(w.position.z<0?w.rotation.y>.1 && w.rotation.y<=.421:w.rotation.y===0); }
  assert.ok(!car.flare.visible); v.boost=true; step(); assert.ok(car.flare.visible,"nitro");
  assert.ok(car.shadow); v.hp=60; step(); assert.ok(car.alarm.visible);
  const roof=boxOf(car.shell.children[0]).max.y; assert.ok(boxOf(car.alarm).min.y<roof+.02,"the alarm sits on the roof");
  fleet.dispose();
});

test("both cars stand side by side in their own shapes and mirror the sky, and leave nothing behind",async()=>{
  const sky=new T.Texture(), s=await stage(sky), {car,terzo,fleet,scene,art}=s;
  const names=root=>new Set(meshes(root).map(o=>o.name.split("_")[0]).filter(Boolean));
  assert.ok(names(car.root).has("quadra") && !names(car.root).has("rover")); assert.ok(!names(terzo.root).has("quadra"));
  const paint=meshes(car.root).map(o=>o.material).filter(m=>m.isMeshStandardMaterial); assert.ok(paint.length>=5);
  for(const m of paint) { assert.equal(m.envMap,sky); assert.equal(m.envMapIntensity,1.35); } assert.equal(SHINE.rover,1.35);
  const freed=[], gone=new Set(), own=new Set(paint);
  for(const o of meshes(art)) for(const x of [o.geometry,o.material]) x.addEventListener("dispose",()=>freed.push(o.name));
  for(const m of own) m.addEventListener("dispose",()=>gone.add(m));
  fleet.dispose();
  assert.equal(gone.size,own.size); assert.deepEqual(freed,[],"the cache keeps the art"); assert.equal(scene.children.length,0); assert.equal(fleet.coats.size,0);
});

test("without its file the Quadra still has a hull, with or without the shared one",async()=>{
  for(const shared of [true,false]) { const {car,fleet,v,step}=await stage(null,false,shared); assert.equal(car.wheels.length,4); v.speed=9; step(); assert.ok(meshes(car.root).length>4); fleet.dispose(); }
});

for(const id of MAPS) test(id+" parks one Quadra on clear, dry, level ground with a free lane ahead",()=>{
  const {collision:c,manifest}=mapWorld(id), list=pads[id].filter(p=>p[4]==="quadra"); assert.equal(list.length,1);
  const pad=list[0], [x,y,z,yaw]=pad; assert.equal(pads[id].indexOf(pad),pads[id].findIndex(p=>p[4]),"appended: older ids keep their hull");
  assert.ok(y>=0 && c.inside(x,z,4)); assert.equal(c.blocked(x,y,z,3.2,3,.01),false);
  assert.ok(!c.blocked(x,y+3,z,4.8,42,0),"open sky");
  for(let k=0;k<16;k++) for(const r of [1,2,3]) assert.equal(c.ground(x+r*Math.cos(k*Math.PI/8),y+.3,z+r*Math.sin(k*Math.PI/8),.1,.05),y,"level");
  for(const [a,,b] of Object.values(manifest.spawns).flat()) assert.ok(Math.hypot(x-a,z-b)>2.7,"spawn");
  for(const {p,r} of manifest.hardpoints) assert.ok(Math.hypot(x-p[0],z-p[2])>r+2.2,"objective");
  for(const p of pads[id]) if(p!==pad) assert.ok(Math.hypot(x-p[0],z-p[2])>=8,"another vehicle");
  for(let d=0,h=y;d<=18;d+=.25) { const u=x-Math.sin(yaw)*d, w=z-Math.cos(yaw)*d; h=c.ground(u,h,w,.1,.48,false); assert.ok(h>=0 && !c.blocked(u,h,w,2.2,2.1,.48),"lane at "+d); }
});

test("the big map has both cars, the bike and its helicopters, and only pads without a name fly",()=>{
  const m=createMatch({world,size:1});
  assert.deepEqual(m.vehicles.map(titleOf),["TERZO MILLENNIO","MI-24 HIND","MI-24 HIND","MI-24 HIND","QUADRA V-TECH","KUSANAGI GT"]);
  for(const id of MAPS) pads[id].forEach((p,i)=>assert.equal(flies(p,i),i>0 && !p[4]));
  const v=quadraOf(m); assert.deepEqual([v.hp,v.maxHp,v.seats.length,v.air,v.kind],[500,500,4,false,"rover"]);
});

test("the card names each vehicle",()=>{
  const m=createMatch({world,size:1}); assert.deepEqual([0,1,4].map(i=>rideReadout(m.vehicles[i]).name),["TERZO MILLENNIO","MI-24 HIND","QUADRA V-TECH"]);
  const v=quadraOf(m); Object.assign(v,{speed:29,boost:true,hp:100}); const q=rideReadout(v);
  assert.equal(q.kmh,104); assert.equal(q.state,"ON"); assert.equal(q.to,1); assert.match(q.alert,/EXIT/);
});

test("the Quadra pulls harder and slides further than the Terzo, to the same top speeds",()=>{
  const run=(style,plan)=>{ const {m,v}=aboard("verdantnexus"); v.style=style; const out=[]; for(const [n,cmd] of plan) { for(let i=0;i<n;i++) m.fleet.drive(v,{...idle,...cmd},TICK); out.push({speed:v.speed,side:Math.abs(v.side)}); } return out; };
  const go={moveZ:1}, plan=[[60,go],[180,go],[180,{...go,buttons:BTN.sprint}],[20,{...go,moveX:1,buttons:BTN.jump}]];
  const a=run("",plan), b=run("quadra",plan);
  assert.ok(b[0].speed>a[0].speed*1.15); assert.ok(Math.abs(a[1].speed-18)<.01 && Math.abs(b[1].speed-18)<.01); assert.ok(Math.abs(a[2].speed-29)<.01 && Math.abs(b[2].speed-29)<.01);
  assert.ok(b[3].side>a[3].side*1.03,"drift "+b[3].side+" / "+a[3].side);
});

test("every seat steps out onto free ground, parked or on the road, on every map",()=>{
  for(const id of MAPS) for(let seat=0;seat<4;seat++) {
    const {m,v,p,run}=aboard(id,seat), c=mapWorld(id).collision; if(!seat) run(100,{moveZ:1});
    assert.ok(m.fleet.exit(p),id+" seat "+seat); assert.equal(p.ride,null); assert.equal(v.seats[seat],null);
    assert.ok(c.ground(p.x,p.y,p.z,.24,.4)>=0 && !c.blocked(p.x,p.y,p.z,.36,1.82,.01)); assert.ok(Math.hypot(p.x-v.x,p.z-v.z)>v.r+.3);
  }
});

test("six vehicles travel on both lanes in 18 bytes each, and too many are refused",()=>{
  const {m,v,run}=aboard("verdantnexus"); run(60,{moveZ:1,buttons:BTN.sprint}); assert.equal(VEHICLE_BYTES,18);
  const live=decodeFrame(new DataView(encodeFrame({vehicles:m.vehicles,count:0,shots:0,score:[0,0]},null,[],[],"[]").buffer));
  const bytes=wire.encodePacket({type:wire.MSG_S2C_SNAPSHOT,combatants:[],vehicles:m.vehicles}), snap=wire.decodePacket(bytes);
  assert.deepEqual(snap.vehicles,live.vehicles); assert.equal(snap.vehicles.length,6);
  const got=snap.vehicles[4]; assert.deepEqual([got.id,got.kind,got.boost,got.hp,got.seats],[5,"rover",true,500,[0,null,null,null]]);
  assert.ok(Math.hypot(got.x-v.x,got.z-v.z)<.02 && Math.abs(got.speed-v.speed)<=.13);
  assert.equal(readVehicles(new DataView(new ArrayBuffer(8*18)),0,8),null);
  // The other end knows the hull from the id alone, and keeps it.
  const other=createMatch({world,size:1}); other.fleet.sync(snap.vehicles); for(let i=0;i<120;i++) other.fleet.tick(TICK,true);
  const seen=quadraOf(other); assert.equal(seen.style,"quadra"); assert.ok(Math.hypot(seen.x-v.x,seen.z-v.z)<.05); assert.equal(titleOf(seen),"QUADRA V-TECH");
});

test("a room serves the Quadra to everybody",()=>{
  const room=new FpsRoom({map:"verdantnexus",botFill:false}); assert.equal(room.vehicles.length,6); assert.equal(titleOf(room.vehicles[4]),"QUADRA V-TECH");
});

test("bots find a way with the Quadra even where the Terzo cannot go",()=>{
  let metres=0; const m=createMatch({world:mapWorld("citadelruins"),size:6,seed:7}), v=quadraOf(m); let x=v.x,z=v.z;
  for(let i=0;i<90/TICK && metres<30;i++) { m.step({}); if(v.seats[0]!=null) metres+=Math.min(1,Math.hypot(v.x-x,v.z-z)); x=v.x; z=v.z; }
  assert.ok(metres>=30,"driven "+metres.toFixed(1)+" m");
});
