import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { axle, SHINE, vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { rideReadout } from "../src/games/blockzero/hud.js";
import { CREW, createFleet, critical, flies, pads, titleOf, topSpeed } from "../src/games/blockzero/vehicles.js";
import { MAX_VEHICLES, readVehicles, VEHICLE_BYTES, writeVehicles } from "../src/games/blockzero/vehicle-wire.js";
import { mapMeta } from "../src/games/blockzero/map-blueprint.js";
import { decodeFrame, encodeFrame } from "../src/games/blockzero/netcode.js";
import { createCollision } from "../src/games/blockzero/collision.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { BTN, createMatch, TICK } from "../src/games/blockzero/sim.js";
import * as wire from "../worker/fps-protocol.js";
import { FpsRoom } from "../worker/fps-room.js";

const read=name=>readFileSync(new URL("../public/blockzero/tex/"+name+".glb",import.meta.url));
const file=read("bike"), json=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(()=>({name:"EXT_texture_webp",loadTexture:async()=>new T.Texture()}));
const decode=async(b=file)=>(await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),"")).scene;
const boxOf=o=>new T.Box3().setFromObject(o,true), near=(a,b,e,why)=>assert.ok(Math.abs(a-b)<=e,`${why??"value"}: ${a} is not ${b}`);
const meshes=root=>{ const out=[]; root.traverse(o=>{ if(o.isMesh) out.push(o); }); return out; };
const shown=root=>{ const out=[]; root.traverseVisible(o=>{ if(o.isMesh) out.push(o); }); return out; };
const WHEELS=["bike_wheel_front","bike_wheel_rear"], MAPS=["verdantnexus","neorebirth","coastalmeridian"], EMPTY=[null,null,null,null];
const idle={yaw:0,pitch:0,moveX:0,moveZ:0,buttons:0,slot:-1,streak:-1}, repeat=(n,f)=>{ for(let i=0;i<n;i++) f(i); };
const bikeOf=m=>m.vehicles.find(v=>v.style==="bike");
const put=(p,v,dx=0)=>Object.assign(p,{x:v.x+dx,y:v.y,z:v.z,shield:0,wait:0});
const party=(id,n=2,teams=()=>0)=>createMatch({world:mapWorld(id),roster:Array.from({length:n},(_,i)=>({id:i,team:teams(i),bot:false,loadout:{primary:"bx14"}}))});
/** A match with one person on the bike. */
const aboard=(id,seat=0)=>{
  const m=party(id), v=bikeOf(m), p=m.list[0]; put(p,v); assert.ok(m.fleet.request(p,1));
  if(seat) assert.ok(m.fleet.request(p,seat+3)); assert.equal(p.seat,seat);
  return {m,v,p,run:(n,cmd)=>repeat(n,()=>m.step({0:{...idle,...cmd}}))};
};

// The model -------------------------------------------------------------------
test("bike.glb is small, compressed, credited and has every node",()=>{
  assert.ok(file.length<=360_000,file.length+" bytes");
  assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression") && json.extensionsUsed.includes("EXT_texture_webp"));
  assert.ok(json.images.length===4 && json.images.every(i=>i.mimeType==="image/webp"));
  assert.deepEqual(json.nodes.map(n=>n.name).sort(),["bike_body","bike_nitro",...WHEELS]);
  const parts=json.meshes.flatMap(m=>m.primitives); assert.ok(parts.length<=6);
  assert.ok(parts.reduce((n,p)=>n+json.accessors[p.indices].count/3,0)<=16000);
  const {extras}=json.nodes.find(n=>n.name==="bike_body");
  assert.equal(extras.author,"JonnyMANSON"); assert.equal(extras.license,"CC-BY-4.0"); assert.match(extras.source,/sketchfab\.com\/.*689d42690adf436fa781aee367d533e3$/);
  // One paint for the whole bike, with lamps bright enough to bloom.
  const [paint]=json.materials; assert.ok(paint.emissiveTexture && paint.normalTexture && paint.extensions.KHR_materials_emissive_strength.emissiveStrength>3);
});

test("the bike stands upright on both tyres, nose to -Z, at the size of a real one",async()=>{
  const art=await decode(), all=new T.Box3(); art.updateMatrixWorld(true);
  for(const name of ["bike_body",...WHEELS]) all.union(boxOf(art.getObjectByName(name)));
  const {x,y,z}=all.getSize(new T.Vector3());
  assert.ok(z>y && y>x,"longer than high, higher than wide"); near(z,2.3,.12,"length"); near(y,1.08,.06,"height"); near(x,.88,.03,"width");
  near(all.min.y,0,.005,"on the road"); near(all.min.x+all.max.x,0,.02,"in the middle");
  const [front,rear]=WHEELS.map(name=>{
    const w=art.getObjectByName(name), b=boxOf(w), {hub}=w.userData;
    near(b.min.y,0,.005,name+" on the road"); near((b.min.y+b.max.y)/2,hub[1],.005); near((b.min.z+b.max.z)/2,hub[2],.005); near(hub[0],0,.005);
    near(b.max.y-b.min.y,b.max.z-b.min.z,.006,name+" is round");
    return hub;
  });
  assert.ok(front[2]<-.5 && rear[2]>.5);
  // The seat lies behind the screen: the bodywork is highest ahead of the middle and lowest in its saddle.
  const tops=[0,0], p=new T.Vector3(), body=art.getObjectByName("bike_body"); body.traverse(o=>{ const at=o.geometry?.attributes.position; for(let i=0;i<at?.count;i++) { p.fromBufferAttribute(at,i).applyMatrix4(o.matrixWorld); if(Math.abs(p.x)<.1) { if(p.z<-.2) tops[0]=Math.max(tops[0],p.y); if(p.z>.05 && p.z<.35) tops[1]=Math.max(tops[1],p.y); } } });
  assert.ok(tops[0]>tops[1]+.15,"screen "+tops[0]+", saddle "+tops[1]);
  const nitro=boxOf(art.getObjectByName("bike_nitro")), {hub}=art.getObjectByName("bike_nitro").userData;
  near(nitro.min.z,hub[2],.02,"the plumes start at the mouths"); assert.ok(nitro.max.z>all.max.z && nitro.min.x<-.12 && nitro.max.x>.12,"one plume on each side of the tyre");
});

// The view ---------------------------------------------------------------------
const world=mapWorld("verdantnexus"), quiet={engine(){},clink(){},dust(){}};
const stage=async({sky=null,own=true,shared=true,ground=()=>0}={})=>{
  const art=own?await decode():null, scene=new T.Scene(), fleet=vehicleView(scene,sky,quiet,{ground},"verdantnexus",shared?await decode(read("vehicles")):null,null,art);
  const all=createMatch({world,size:1}).vehicles, terzo=all[0], v=bikeOf({vehicles:all});
  Object.assign(terzo,{x:0,y:0,z:0,yaw:0,team:0}); Object.assign(v,{x:9,y:0,z:0,yaw:0,team:0});
  const step=(dt=1/60,time=0)=>fleet.update([terzo,v],null,dt,time,9);
  step(0); return {art,scene,fleet,v,step,terzo:fleet.models[0],bike:fleet.models[1]};
};

test("a parked bike is one draw in its exact resting pose and lets go of its wheels when it moves",async()=>{
  const {v,bike,fleet,step}=await stage(), {parked,body,wheels}=bike, joints=[body,...wheels];
  assert.equal(parked.name,"bike_parked"); assert.ok(parked.visible && joints.every(j=>!j.visible));
  assert.deepEqual(shown(bike.root).filter(o=>o!==bike.shadow),[parked],"one draw besides the contact shadow");
  bike.root.updateMatrixWorld(true);
  const original=new T.Box3(), baked=boxOf(parked); for(const j of joints) original.union(boxOf(j));
  for(const side of ["min","max"]) assert.ok(original[side].distanceTo(baked[side])<1e-5);
  assert.equal(parked.geometry.index.count,joints.reduce((n,j)=>n+j.children[0].geometry.index.count,0));
  for(const [key,x] of [["roll",.1],["speed",.5]]) { v[key]=x; step(); assert.ok(!parked.visible && joints.every(j=>j.visible),key); v[key]=0; if(key==="roll") { step(); assert.ok(parked.visible); } }
  let freed=0; parked.geometry.addEventListener("dispose",()=>freed++); fleet.dispose(); assert.equal(freed,1);
});

test("the whole bike leans as one about its tyres and never sinks into the road",async()=>{
  const {v,bike,fleet,step}=await stage(); v.speed=20;
  for(const roll of [0,.2,-.2,.4,-.4]) {
    v.roll=roll; step(); bike.root.updateMatrixWorld(true); assert.equal(bike.shell.rotation.z,roll);
    const low=Math.min(...[bike.body,...bike.wheels].map(o=>boxOf(o).min.y)); assert.ok(low>-.03 && low<.02,"lowest point "+low+" at "+roll);
    const up=new T.Vector3(0,1,0).transformDirection(bike.wheels[1].parent.matrixWorld); near(up.x,-Math.sin(roll),1e-6,"to the side of the turn");
  }
  for(const o of [bike.body,...bike.wheels,bike.flare,bike.alarm,...bike.riders]) { let q=o; while(q && q!==bike.shell) q=q.parent; assert.equal(q,bike.shell); }
  v.roll=0; step(); assert.deepEqual([bike.shell.rotation.z,bike.shell.position.y],[0,0]); fleet.dispose();
});

test("both wheels follow a slope, and stand still on the level",async()=>{
  const {v,bike,fleet,step}=await stage({ground:(x,y,z)=>-z*.2}); v.speed=0; repeat(90,()=>step());
  bike.root.updateMatrixWorld(true); assert.ok(bike.shell.rotation.x>.15,"nose up the hill");
  for(const w of bike.wheels) { const at=w.getWorldPosition(new T.Vector3()); near(at.y-(-at.z*.2),w.baseY/Math.cos(Math.atan(.2)),.02,w.name); } fleet.dispose();
});

test("tyre and rim spin as one about the hub, and only the front wheel steers, a little",async()=>{
  const {v,bike,fleet,step}=await stage(), at=new T.Vector3();
  assert.deepEqual(bike.wheels.map(w=>w.name),WHEELS); assert.deepEqual(bike.wheels.map(w=>Math.sign(w.position.z)),[-1,1]);
  for(const w of bike.wheels) {
    w.updateWorldMatrix(true,true); const back=w.matrixWorld.clone().invert(), flat=[];
    for(const o of meshes(w)) for(let i=0,p=o.geometry.attributes.position;i<p.count;i++) { at.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).applyMatrix4(back); flat.push([at.y,at.z]); }
    assert.ok(Math.hypot(...axle(flat))<.006,w.name+" runs true");
  }
  v.speed=8; repeat(90,i=>{ v.yaw+=.05; step(1/60,i/60); });
  const [front,rear]=bike.wheels; near(front.rotation.x,-8*1.5/front.baseY,.01); near(rear.rotation.x,-8*1.5/rear.baseY,.01);
  assert.ok(front.rotation.y>.1 && front.rotation.y<=.221); assert.equal(rear.rotation.y,0); fleet.dispose();
});

test("nitro burns at the two pipes only on boost, and each taken seat shows its rider",async()=>{
  const {v,bike,fleet,step}=await stage(); step(); assert.ok(!bike.flare.visible);
  v.speed=25; v.boost=true; repeat(30,()=>step()); assert.ok(bike.flare.visible && bike.flare.scale.z>.6);
  bike.root.updateMatrixWorld(true); const fire=boxOf(bike.flare).translate(new T.Vector3(-9,0,0)); near(fire.min.z,.79,.03,"at the mouths"); assert.ok(fire.min.x<-.12 && fire.max.x>.12 && fire.max.y<.35);
  assert.deepEqual(bike.riders.map(r=>r.visible),[false,false]);
  v.seats=[3,null,null,null]; step(); assert.deepEqual(bike.riders.map(r=>r.visible),[true,false]);
  v.seats=[3,4,null,null]; step(); assert.deepEqual(bike.riders.map(r=>r.visible),[true,true]);
  for(const r of bike.riders) { bike.root.updateMatrixWorld(true); const b=boxOf(r); assert.ok(b.min.y>.2 && b.max.y>1.45 && b.max.y<1.8 && b.max.x-b.min.x<.85); }
  v.seats=[...EMPTY]; v.boost=false; v.speed=0; repeat(90,()=>step()); assert.ok(!bike.flare.visible && bike.riders.every(r=>!r.visible)); fleet.dispose();
});

test("the bike mirrors the sky of its map and leaves nothing behind",async()=>{
  const sky=new T.Texture(), {bike,terzo,fleet,scene,art}=await stage({sky}); assert.equal(SHINE.bike,1.3);
  const paint=new Set([bike.body,...bike.wheels].flatMap(meshes).map(o=>o.material)); assert.equal(paint.size,1,"one paint");
  for(const m of paint) { assert.equal(m.envMap,sky); assert.equal(m.envMapIntensity,1.3); }
  assert.ok(!meshes(terzo.root).some(o=>o.name.startsWith("bike")));
  const freed=[]; for(const o of meshes(art)) for(const x of [o.geometry,o.material]) x.addEventListener("dispose",()=>freed.push(o.name));
  fleet.dispose(); assert.deepEqual(freed,[],"the cache keeps the art"); assert.equal(scene.children.length,0); assert.equal(fleet.coats.size,0);
});

test("without its file the bike keeps its outline, on two wheels",async()=>{
  for(const shared of [true,false]) {
    const {bike,fleet,v,step,scene}=await stage({own:false,shared}); bike.root.updateMatrixWorld(true);
    const b=new T.Box3(); for(const o of shown(bike.shell)) b.union(boxOf(o)); const size=b.getSize(new T.Vector3());
    assert.ok(size.z>2 && size.z<2.6 && size.y>.9 && size.y<1.2 && size.x>.6 && size.x<.95,size.toArray().join()); near(b.min.y,0,.02);
    assert.equal(bike.wheels.length,2); v.speed=9; v.boost=true; v.roll=.3; repeat(20,()=>step()); assert.ok(bike.flare.visible && bike.wheels.every(w=>w.rotation.x<-1)); assert.equal(bike.shell.rotation.z,.3);
    fleet.dispose(); assert.equal(scene.children.length,0);
  }
});

// Where it stands ----------------------------------------------------------------
for(const id of MAPS) test(id+" parks one bike on clear, dry, level ground with a free lane ahead",()=>{
  const {collision:c,manifest}=mapWorld(id), list=pads[id].filter(p=>p[4]==="bike"); assert.equal(list.length,1);
  const [pad]=list, [x,y,z,yaw]=pad; assert.equal(pads[id].indexOf(pad),pads[id].length-1,"appended: older ids keep their hull"); assert.ok(!flies(pad,pads[id].length-1));
  assert.ok(y>=0 && c.inside(x,z,4)); assert.equal(c.blocked(x,y,z,2.4,3,.01),false);
  repeat(16,k=>{ for(const r of [1,2]) assert.equal(c.ground(x+r*Math.cos(k*Math.PI/8),y+.3,z+r*Math.sin(k*Math.PI/8),.1,.05),y,"level"); });
  for(const [a,,b] of Object.values(manifest.spawns).flat()) assert.ok(Math.hypot(x-a,z-b)>2.7,"spawn");
  for(const {p,r} of manifest.hardpoints) assert.ok(Math.hypot(x-p[0],z-p[2])>r+2.2,"objective");
  for(const p of pads[id]) if(p!==pad) assert.ok(Math.hypot(x-p[0],z-p[2])>=8,"another vehicle");
  for(let d=0,h=y;d<=18;d+=.25) {
    const u=x-Math.sin(yaw)*d, w=z-Math.cos(yaw)*d; h=c.ground(u,h,w,.1,.48,false); assert.ok(h>=0 && !c.blocked(u,h,w,2.2,2.1,.48),"lane at "+d);
    for(const p of pads[id]) if(p!==pad) assert.ok(Math.hypot(u-p[0],w-p[2])>4.4,"a hull in the lane at "+d);
  }
  assert.equal(mapMeta(id).bike,true);
});
test("no other map has a bike, Frost Station least of all",()=>{
  for(const id of Object.keys(pads)) if(!MAPS.includes(id)) { assert.ok(!pads[id].some(p=>p[4]==="bike"),id); assert.equal(mapMeta(id).bike,false); }
  assert.equal(pads.froststation.length,3);
});

// Riding ------------------------------------------------------------------------
test("two seats, 320 armour and its own name",()=>{
  const m=party("verdantnexus",4), v=bikeOf(m), [a,b,c]=m.list;
  assert.deepEqual([v.hp,v.maxHp,v.capacity,v.air,v.kind,titleOf(v)],[320,320,2,false,"rover","KUSANAGI GT"]); assert.deepEqual(v.seats,EMPTY);
  for(const p of [a,b,c]) put(p,v,2);
  assert.ok(m.fleet.request(a,1) && m.fleet.request(b,1)); assert.deepEqual([a.seat,b.seat],[0,1]);
  assert.equal(m.fleet.nearby(c),undefined,"full"); for(const action of [1,2,3,4,5,6]) assert.equal(m.fleet.request(c,action),false);
  for(const action of [2,3,4,5,6]) assert.equal(m.fleet.request(a,action),false,"no third seat to move to");
  assert.ok(m.fleet.exit(b)); assert.ok(m.fleet.request(a,2)); assert.equal(a.seat,1); assert.ok(m.fleet.request(a,2)); assert.equal(a.seat,0);
  // Both sit on the saddle, one behind the other, and not beside the hull.
  assert.ok(m.fleet.request(b,1)); const s=Math.sin(v.yaw), k=Math.cos(v.yaw), local=p=>[(p.x-v.x)*k-(p.z-v.z)*s,(p.x-v.x)*s+(p.z-v.z)*k];
  near(local(a)[0],0,1e-9); near(local(b)[0],0,1e-9); assert.ok(local(b)[1]>local(a)[1]+.3);
  assert.equal(critical({...v,hp:129}),false); assert.equal(critical({...v,hp:127}),true);
});

test("a person takes the bars from a bot, which moves to the back or gets off",()=>{
  for(const full of [false,true]) {
    const m=party("verdantnexus",3), v=bikeOf(m), [p,bot,mate]=m.list; bot.bot=mate.bot=true; for(const q of m.list) put(q,v,2);
    assert.ok(m.fleet.request(bot,1)); if(full) assert.ok(m.fleet.request(mate,1));
    assert.ok(m.fleet.request(p,1)); assert.equal(p.seat,0); assert.equal(v.seats[0],p.id);
    if(full) { assert.equal(v.seats[1],mate.id); assert.equal(bot.ride,null); } else assert.equal(v.seats[1],bot.id);
    assert.deepEqual(v.seats.slice(2),[null,null]);
  }
});

test("the passenger fires the weapon they carry, the rider does not",()=>{
  const {m,p,run}=aboard("verdantnexus",1), mag=p.guns[p.gun].mag; run(30,{buttons:BTN.fire}); assert.ok(p.guns[p.gun].mag<mag && p.shots>0);
  const solo=aboard("verdantnexus"); solo.run(30,{buttons:BTN.fire}); assert.equal(solo.p.shots,0); assert.ok(m.list[0].ride);
});

test("it pulls harder and turns tighter than both cars, with a little more on nitro",()=>{
  // On an endless plain, so that nothing but the hull decides.
  const plain=createCollision([[[-900,-2,-900],[900,0,900]]],[1800,1800]);
  const run=(style,plan)=>{ const p={id:0,team:0,hp:100}, fleet=createFleet("verdantnexus",()=>plain,[p]), v=bikeOf({vehicles:fleet.list}), out=[]; put(p,v); assert.ok(fleet.request(p,1)); v.style=style; v.yaw=0; for(const [n,cmd] of plan) { const yaw=v.yaw; repeat(n,()=>fleet.drive(v,{...idle,...cmd},TICK)); out.push({speed:v.speed,turn:Math.abs(v.yaw-yaw),side:Math.abs(v.side)}); } return out; };
  const go={moveZ:1}, plan=[[60,go],[180,go],[150,{...go,buttons:BTN.sprint}],[24,{...go,moveX:-1}],[20,{...go,moveX:1,buttons:BTN.jump}]];
  const [bike,quadra,terzo]=["bike","quadra",""].map(s=>run(s,plan));
  for(const car of [quadra,terzo]) { assert.ok(bike[0].speed>car[0].speed*1.08); assert.ok(bike[2].speed>car[2].speed+1 && bike[2].speed<car[2].speed+3); assert.ok(bike[3].turn>car[3].turn*1.2); }
  near(bike[1].speed,19,.01); near(bike[2].speed,31,.01); assert.equal(topSpeed({style:"bike"}),31); assert.equal(topSpeed({style:"quadra"}),29); assert.ok(bike[2].speed*4<=127,"fits the wire");
  assert.ok(bike[4].side>1,"the handbrake lets the tail out "+bike[4].side);
});

test("it leans with the bars and with its speed, up to .40 rad, and stands up again",()=>{
  const lean=(speed,turn)=>{ const {m,v}=aboard("verdantnexus"); let most=0; repeat(120,()=>{ v.speed=speed; m.fleet.drive(v,{...idle,moveX:turn,moveZ:speed/31,buttons:speed>19?BTN.sprint:0},TICK); most=Math.max(most,Math.abs(v.roll)); }); return {roll:v.roll,most,m,v}; };
  const slow=lean(4,1).roll, mid=lean(9,1).roll, half=lean(18,.5).roll, right=lean(18,1), left=lean(18,-1);
  assert.ok(right.roll<-.38 && left.roll>.38,"into the turn"); assert.ok(right.most<=.4 && left.most<=.4);
  assert.ok(Math.abs(slow)<Math.abs(mid) && Math.abs(mid)<Math.abs(right.roll)); near(half,right.roll/2,.02);
  const {m,v}=right; m.fleet.exit(m.list[0]); repeat(5/TICK,()=>m.step({})); near(v.roll,0,.0011); assert.equal(v.speed,0);
});

test("both seats step out onto free ground, parked and on the road, on every map",()=>{
  for(const id of MAPS) for(const seat of [0,1]) for(const metres of [0,60,140]) {
    const {m,v,p}=aboard(id), c=mapWorld(id).collision; repeat(metres,()=>m.step({0:{...idle,moveZ:1,moveX:.15}})); if(seat) assert.ok(m.fleet.request(p,4));
    assert.ok(m.fleet.exit(p),id+" seat "+seat); assert.equal(p.ride,null); assert.equal(v.seats[seat],null);
    assert.ok(c.ground(p.x,p.y,p.z,.24,.4)>=0 && !c.blocked(p.x,p.y,p.z,.36,1.82,.01),id+" has room"); assert.ok(Math.hypot(p.x-v.x,p.z-v.z)>v.r+.3 && Math.abs(p.y-v.y)<1.6);
  }
});

test("bullets meet the bike and its riders in a narrow box",()=>{
  const m=party("verdantnexus"), v=bikeOf(m); Object.assign(v,{yaw:0});
  const from=(x,y,z,dx,dz)=>m.fleet.trace(null,v.x+x,v.y+y,v.z+z,dx,0,dz,20);
  assert.equal(from(5,1,0,-1,0)?.struck,v); near(from(5,1,0,-1,0).t,4.54,.01); assert.equal(from(5,1.5,0,-1,0)?.struck,v); assert.equal(from(5,1.7,0,-1,0),null);
  assert.equal(from(.7,1,5,0,-1),null,"past the bars"); assert.equal(from(.3,1,5,0,-1)?.struck,v); assert.equal(from(5,1,1.5,-1,0),null,"behind the tail");
});

// Over the wire --------------------------------------------------------------------
test("six vehicles travel on both lanes in 18 bytes each, and a seventh is refused",()=>{
  assert.deepEqual([VEHICLE_BYTES,MAX_VEHICLES],[18,6]); for(const id of Object.keys(pads)) assert.ok(pads[id].length<=MAX_VEHICLES,id);
  const {m,v,run}=aboard("verdantnexus"); run(70,{moveZ:1,buttons:BTN.sprint}); run(30,{moveZ:1,moveX:1,buttons:BTN.sprint}); assert.ok(v.roll<-.25);
  const live=decodeFrame(new DataView(encodeFrame({vehicles:m.vehicles,count:0,shots:0,score:[0,0]},null,[],[],"[]").buffer));
  const snap=wire.decodePacket(wire.encodePacket({type:wire.MSG_S2C_SNAPSHOT,combatants:[],vehicles:m.vehicles}));
  assert.deepEqual(snap.vehicles,live.vehicles); assert.equal(snap.vehicles.length,6);
  const got=snap.vehicles[5]; assert.deepEqual([got.id,got.kind,got.boost,got.hp,got.seats],[6,"rover",true,320,[0,null,null,null]]);
  near(got.roll,v.roll,.0051); near(got.speed,v.speed,.126); assert.ok(Math.hypot(got.x-v.x,got.z-v.z)<.02);
  const view=new DataView(new ArrayBuffer(7*18)), row=i=>({...v,id:i+1,seats:EMPTY}); writeVehicles(view,0,Array.from({length:7},(_,i)=>row(i)));
  assert.equal(readVehicles(view,0,6).length,6); assert.equal(readVehicles(view,0,7),null);
  // The other end knows the bike from the id alone, and keeps its name, seats and lean.
  const other=createMatch({world,size:1}); other.fleet.sync(snap.vehicles); repeat(120,()=>other.fleet.tick(TICK,true));
  const seen=bikeOf(other); assert.deepEqual([seen.capacity,titleOf(seen),seen.maxHp],[2,"KUSANAGI GT",320]); near(seen.roll,v.roll,.01); assert.ok(Math.hypot(seen.x-v.x,seen.z-v.z)<.05);
});

test("a room serves the bike, keeps the third person off it and lets the passenger shoot",()=>{
  const room=new FpsRoom({map:"verdantnexus",targetPlayers:4,now:()=>0}), v=room.vehicles[5]; assert.equal(room.vehicles.length,6); assert.equal(titleOf(v),"KUSANAGI GT");
  const crew=room.players.slice(0,3); for(const p of crew) { p.team=1; p.isBot=false; Object.assign(p,{x:v.x+2,y:v.y,z:v.z}); p.vehicle=1; } room.tick();
  assert.deepEqual(v.seats,[crew[0].id,crew[1].id,null,null]); assert.equal(crew[2].ride??null,null);
  const [rider,passenger]=crew, fire=p=>room.shoot(p,{weaponSlot:p.weapon,ox:p.x,oy:p.y+1.62,oz:p.z,dx:1,dy:0,dz:0,seq:1,renderTick:room.serverTick}); for(const p of crew) p.nextShot=0;
  assert.equal(fire(rider),false); const {mag}=passenger; assert.equal(fire(passenger),true); assert.equal(passenger.mag,mag-1);
});

// Bots -------------------------------------------------------------------------------
for(const id of MAPS) test(id+": bots reach the end of nearly every trip on the bike",()=>{
  const w=mapWorld(id), m=createMatch({world:w,roster:[{id:0,team:0,bot:true}]}), [p]=m.list; let done=0, all=0;
  for(const h of w.manifest.hardpoints) for(const wits of [0,1]) {
    const to={x:h.p[0],y:h.p[1],z:h.p[2]}, fleet=createFleet(id,()=>w.collision,[p],{size:w.manifest.size}), v=bikeOf({vehicles:fleet.list}); fleet.survey(w.nav.nodes);
    if(Math.hypot(to.x-v.x,to.z-v.z)<CREW.far) continue;
    Object.assign(p,{x:v.x,y:v.y,z:v.z,hp:100,ride:null,seat:-1}); assert.ok(fleet.request(p,1)); all++;
    let n=0; for(;p.ride && n<1800;n++) { fleet.crew(p,to,wits,1/30,null,null); if(p.ride) fleet.drive(v,v.ai,1/30); fleet.tick(1/30); }
    assert.ok(!p.ride,"never for ever"); if(v.ai.end && Math.hypot(p.x-v.ai.end.x,p.z-v.ai.end.z)<CREW.near+4) done++;
  }
  assert.ok(all>=4 && done>=all*.85,done+" of "+all);
});
test("three bots never share the bike",()=>{
  const m=createMatch({world,roster:[0,1,2].map(id=>({id,team:0,bot:true}))}), v=bikeOf(m), to={x:153,y:0,z:83}; m.fleet.survey(world.nav.nodes);
  for(const p of m.list) { put(p,v,1.5+p.id*.1); Object.assign(p,{grounded:true,askIn:0,footUntil:0}); m.fleet.crew(p,to,1,TICK,null,null); }
  assert.deepEqual(v.seats,[0,1,null,null]); assert.equal(m.list[2].ride??null,null);
});
test("a hundred-player Resurgence spends little on its vehicles",t=>{
  const m=createMatch({world,mode:"resurgence",size:100,seed:3}); assert.equal(m.vehicles.length,6); let spent=0; const {fleet}=m;
  for(const key of ["crew","drive","tick","separate"]) { const run=fleet[key]; fleet[key]=(...a)=>{ const at=performance.now(); try { return run(...a); } finally { spent+=performance.now()-at; } }; }
  repeat(30/TICK,()=>m.step({})); spent=0; const n=10/TICK; repeat(n,()=>m.step({})); t.diagnostic((spent/n).toFixed(4)+" ms a tick with "+m.list.length+" players");
  assert.ok(spent/n<.15,(spent/n).toFixed(3)+" ms");
});

// The card -----------------------------------------------------------------------------
test("the card reads the bike's own limits",()=>{
  const v=bikeOf(createMatch({world,size:1})); let q=rideReadout(v); assert.deepEqual([q.name,q.kmh,q.label,q.state,q.hp,q.hull,q.alert],["KUSANAGI GT",0,"NITRO","READY",320,1,""]);
  Object.assign(v,{speed:31,boost:true,hp:80}); q=rideReadout(v); assert.deepEqual([q.kmh,q.to,q.state,q.hot],[112,1,"ON",true]); assert.match(q.alert,/EXIT/);
});
