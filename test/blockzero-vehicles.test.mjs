import {test} from "node:test";
import assert from "node:assert/strict";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createMatch, BTN, TICK} from "../src/games/blockzero/sim.js";
import {createFleet, critical} from "../src/games/blockzero/vehicles.js";
import {createCollision} from "../src/games/blockzero/collision.js";
import {createInput} from "../src/games/blockzero/input.js";
import {createTheatre} from "../src/games/blockzero/theatre.js";
import {encodeCommands, decodeCommands, encodeFrame, decodeFrame, quantise} from "../src/games/blockzero/netcode.js";
import {FpsRoom} from "../worker/fps-room.js";
import {LiveRoom} from "../worker/fps-live.js";
import * as wire from "../worker/fps-protocol.js";
import {PerspectiveCamera, Scene} from "three";

const neo=mapWorld("neorebirth");
const repeat=(n,fn)=>{ for (let i=0;i<n;i++) fn(i); };
const idle={yaw:0,pitch:0,moveX:0,moveZ:0,buttons:0,slot:-1,streak:-1};
const near=(p,v,dx=3)=>Object.assign(p,{x:v.x+dx,y:v.y,z:v.z,shield:0,wait:0});
const fixture=(n=1,primary="bx14")=>createMatch({world:neo,
  roster:Array.from({length:n},(_,id)=>({id,team:id===n-1?1:0,bot:false,loadout:{primary}}))});
const advance=(m,n,cmd={})=>repeat(n,()=>m.step({0:{...idle,...cmd}}));

for (const id of ["neorebirth","coastalmeridian","canyonoutpost","froststation","citadelruins"]) {
  test(id+" has clear ground, spawn separation and unobstructed flight decks",()=>{
    const world=mapWorld(id), {collision:c,manifest}=world,m=createMatch({world,size:1});
    assert.equal(m.vehicles.length,{neorebirth:5,coastalmeridian:4}[id]??3);
    for (const v of m.vehicles) {
      const {x,y,z,r,height,air,style}=v;
      assert.equal(v.hp,air?420:style==="bike"?320:500);
      assert.equal(c.ground(x,y,z),y);
      assert.equal(c.blocked(x,y,z,r,height,.01),false);
      for (const [a,b,d] of Object.values(manifest.spawns).flat())
        assert.ok(Math.hypot(x-a,y-b,z-d)>r+.5);
      for (const {p:[a,b,d],r:size} of manifest.hardpoints)
        assert.ok(Math.hypot(x-a,y-b,z-d)>size+1.5);
      if (!air) {
        const p=m.list[0];
        near(p,v,0);
        assert.ok(m.fleet.request(p,1));
        advance(m,190,{moveZ:1});
        assert.ok(Math.hypot(x-v.x,z-v.z)>12,"a clear driving lane out of the pad");
        assert.ok(m.fleet.exit(p));
        assert.ok(!c.blocked(p.x,p.y,p.z,.36,1.82,.01));
        continue;
      }
      assert.ok(!c.blocked(x,y+2.78,z,4.6,42,0));
      assert.ok(!c.blocked(x+4.45*Math.sin(v.yaw),y+1,z+4.45*Math.cos(v.yaw),.5,2,0));
      const p=m.list[0];
      near(p,v,0);
      assert.ok(m.fleet.request(p,1));
      advance(m,700,{buttons:BTN.jump});
      assert.equal(v.y,42);
      advance(m,800,{buttons:BTN.crouch});
      assert.equal(v.y,y);
      assert.ok(m.fleet.exit(p));
    }
  });
}

test("boarding is range, cover and squad checked, with exclusive seat changes",()=>{
  const m=fixture(6),[v]=m.vehicles,[pilot,a,b,c,d,foe]=m.list;
  for (const p of m.list) near(p,v);
  pilot.x=v.x+4.21;
  assert.equal(m.fleet.request(pilot,1),false);
  pilot.x=v.x+4.19;
  advance(m,1,{vehicle:1});
  assert.equal(pilot.seat,0);
  assert.equal(m.fleet.request(foe,1),false);
  for (const p of [a,b,c]) assert.ok(m.fleet.request(p,1));
  assert.deepEqual(v.seats,[0,1,2,3]);
  assert.equal(m.fleet.request(d,1),false);
  assert.equal(m.fleet.request(a,3),false);
  assert.ok(m.fleet.exit(c));
  assert.ok(m.fleet.request(a,2));
  assert.deepEqual(v.seats,[0,null,2,1]);
  assert.ok(m.fleet.request(pilot,4));
  assert.ok(m.fleet.request(d,1));
  assert.equal(d.seat,0);
  m.hurt(d,foe,999,"bx14");
  assert.equal(v.seats[0],null);
  assert.ok(!d.ride);
});

test("a wall blocks boarding and dismount chooses a clear side with room to stand",()=>{
  const p={id:0,team:0,hp:100};
  const col=createCollision([[[ -30,-2,-60],[30,0,60]], [[-5.75,0,37],[-5.45,4,45]]],[60,120]);
  const fleet=createFleet("neorebirth",()=>col,[p]),v=fleet.list[0];
  near(p,v,-3.2);
  assert.equal(fleet.request(p,1),false);
  near(p,v);assert.ok(fleet.request(p,1));
  assert.ok(fleet.exit(p));assert.ok(p.x>-5.45);
  assert.ok(!col.blocked(p.x,p.y,p.z,.36,1.82,0));
  assert.ok(!fleet.occupied(p.x,p.y,p.z));
});

test("rover follows the Citadel ramp, stops at stairs, reverses, boosts and drifts",()=>{
  const m=fixture(),p=m.list[0],[v]=m.vehicles;
  near(p,v);advance(m,1,{vehicle:1});
  advance(m,150,{moveZ:1,buttons:BTN.sprint|BTN.fire});
  assert.ok(v.boost && v.speed>24 && v.y>1);
  assert.equal(p.shots,0);
  advance(m,600,{moveZ:1});
  assert.ok(v.z<-29 && v.z>-30 && v.speed===0);
  assert.ok(!neo.collision.blocked(v.x,v.y,v.z,v.r,v.height,.48));
  advance(m,100,{moveZ:-1});assert.ok(v.speed<0 && v.z>-26);
  advance(m,15,{moveX:1,buttons:BTN.jump});
  assert.ok(v.yaw>0 && v.side!==0 && v.roll!==0);
});

test("heli banks, caps altitude and slides along the perimeter, then hovers for the gunner",()=>{
  const m=fixture(),p=m.list[0],v=m.vehicles[1];
  near(p,v);advance(m,1,{vehicle:1});
  advance(m,640,{buttons:BTN.jump});
  advance(m,40,{moveX:1,moveZ:1});
  assert.ok(v.roll<0 && v.pitch<0);
  advance(m,1800,{moveZ:1,buttons:BTN.jump});
  assert.equal(v.y,42);
  assert.ok(Math.abs(v.z)<=75-v.r && Math.abs(v.x)<=110-v.r);
  assert.ok(!neo.collision.blocked(v.x,v.y,v.z,v.r,v.height,.1));
  advance(m,1,{vehicle:5});advance(m,320,{moveZ:1,buttons:BTN.crouch});
  assert.equal(p.seat,2);assert.equal(v.y,42);assert.equal(v.speed,0);
  advance(m,1,{vehicle:1});assert.ok(!p.ride);
  advance(m,800);assert.ok(p.alive && p.grounded && p.y>=0);
});

for (const primary of ["bx14","longbow","gl40"]) {
  test(primary+" fires from the passenger eye, with live aim, ammo and reload",()=>{
    const m=fixture(2,primary),[p,q]=m.list,[v]=m.vehicles;
    near(p,v);advance(m,1,{vehicle:1});advance(m,1,{vehicle:4});
    const yaw=-Math.PI/2,mag=p.guns[0].mag;
    Object.assign(q,{x:p.x+7,z:p.z,y:p.y,shield:0});
    advance(m,60,{yaw,buttons:BTN.ads});assert.equal(p.ads,1);
    const a={...m.aimOf(p)};
    advance(m,1,{yaw,buttons:BTN.ads|BTN.fire});
    const shot=m.events.find(e=>e.type==="fire");
    assert.deepEqual([shot.ox,shot.oy,shot.oz],[a.x,a.y,a.z]);
    assert.equal(p.guns[0].mag,mag-1);
    if (primary==="gl40") {
      assert.equal(m.frags.length,1);
      assert.equal(m.frags[0].x>a.x,true);
      advance(m,30,{yaw});
      assert.ok(m.events.some(e=>e.type==="explode" && e.kind==="gl40"));
    }
    assert.ok(q.hp<100);assert.equal(v.hp,500);
    advance(m,1,{buttons:BTN.reload});
    assert.ok(p.reloading);
    advance(m,640);assert.equal(p.guns[0].mag,mag);
    advance(m,1,{yaw,buttons:BTN.frag});advance(m,66,{yaw});
    assert.ok(m.events.some(e=>e.type==="toss" && e.frag[0]>p.x));
  });
}

test("mounted projectiles hit another hull, destruction ejects, splashes and resets after 35 s",()=>{
  const m=fixture(3,"gl40"),[p,bystander,enemy]=m.list,[v,heli]=m.vehicles;
  near(p,v);advance(m,1,{vehicle:1});advance(m,1,{vehicle:4});
  Object.assign(heli,{x:p.x+9,y:0,z:p.z});
  near(enemy,heli);assert.ok(m.fleet.request(enemy,1));
  Object.assign(bystander,{x:heli.x,y:0,z:heli.z+4,team:1,shield:0});
  advance(m,40,{yaw:-Math.PI/2,buttons:BTN.fire});
  assert.equal(heli.hp,275);assert.equal(v.hp,500);
  m.fleet.damage(heli,p,129);assert.ok(critical(heli));
  m.fleet.damage(heli,p,200);
  assert.ok(!enemy.ride && heli.seats.every(id=>id===null));
  assert.ok(m.events.some(e=>e.type==="armor") && m.events.some(e=>e.kind==="vehicle"));
  assert.ok(bystander.hp<100);
  repeat(35/TICK-1,()=>m.fleet.tick(TICK));
  assert.equal(heli.hp,0);
  m.fleet.tick(TICK);assert.equal(heli.hp,420);
  assert.deepEqual([heli.x,heli.y,heli.z],[98,5.4,18]);
});

test("both binary lanes carry one-shot requests and a bounded 18-byte fleet trailer",()=>{
  const m=fixture(),p=m.list[0],v=m.vehicles[0];
  near(p,v);advance(m,1,{vehicle:1});advance(m,30,{moveZ:1,moveX:.1,buttons:BTN.sprint});
  const cmd=quantise({...idle,vehicle:6}),commands=encodeCommands([cmd],{first:1,life:1,view:1});
  assert.deepEqual(decodeCommands(new DataView(commands)).list,[cmd]);
  const head={vehicles:m.vehicles,count:0,shots:0,score:[0,0]};
  const frame=encodeFrame(head,null,[],[],'[{"type":"test"}]');
  const live=decodeFrame(new DataView(frame.buffer));
  assert.equal(live.events[0].type,"test");
  const packet={type:wire.MSG_S2C_SNAPSHOT,combatants:[],vehicles:m.vehicles,ring:{x:2,z:3,radius:72}};
  const bytes=wire.encodePacket(packet),decoded=wire.decodePacket(bytes);
  assert.equal(bytes.byteLength,wire.HEADER_BYTES+12+5*18);
  assert.deepEqual(decoded.vehicles,live.vehicles);
  assert.equal(decoded.ring.radius,72);
  assert.deepEqual(decoded.vehicles[0].seats,[0,null,null,null]);
  assert.ok(Math.abs(decoded.vehicles[0].z-v.z)<.01 && decoded.vehicles[0].boost);
  assert.equal(decoded.vehicles[2].kind,"heli");
  assert.equal(wire.decodePacket(bytes.slice(0,-1)),null);
  new Uint8Array(bytes)[wire.HEADER_BYTES+12+15]=0;
  assert.equal(wire.decodePacket(bytes),null,"duplicate seat");
  const input=wire.encodePacket({type:wire.MSG_C2S_INPUT,vehicle:4,utility:2,weaponSlot:0});
  assert.equal(wire.decodePacket(input).vehicle,4);assert.equal(wire.decodePacket(input).utility,2);
  new Uint8Array(input)[17]=28;assert.equal(wire.decodePacket(input),null);
});

function join(room,team=1,primary=0) {
  const packets=[],socket={send:b=>packets.push(wire.decodePacket(b)),close(){}};
  const send=packet=>room.receive(socket,wire.encodePacket(packet));
  room.connect(socket);send({type:wire.MSG_C2S_HELLO,name:"Rider",primary,secondary:4,team});
  const p=room.clients.get(socket).player;
  let seq=0;
  const input=cmd=>send({...idle,type:wire.MSG_C2S_INPUT,seq:++seq,weaponSlot:primary,...cmd});
  const shoot=(dx,dz)=>send({type:wire.MSG_C2S_SHOT,seq,renderTick:room.serverTick,weaponSlot:primary,
    ox:p.x,oy:p.y+1.62,oz:p.z,dx,dy:0,dz});
  return {p,socket,packets,input,shoot};
}

test("directory room arbitrates simultaneous requests, rejects driver fire and releases a lost pilot",()=>{
  const room=new FpsRoom({map:"neorebirth",botFill:false});
  const a=join(room),b=join(room),enemy=join(room,2),v=room.vehicles[0];
  for (const client of [a,b,enemy]) { near(client.p,v);client.input({vehicle:1}); }
  room.tick();
  assert.deepEqual(v.seats,[a.p.id,b.p.id,null,null]);
  const ammo=a.p.mag;a.shoot(1,0);assert.equal(a.p.mag,ammo);
  a.input({moveZ:-1});repeat(5,()=>room.tick());
  assert.ok(v.z<41 && b.p.z<v.z);
  const snap=b.packets.filter(p=>p?.type===wire.MSG_S2C_SNAPSHOT).at(-1);
  assert.deepEqual(snap.vehicles[0].seats,v.seats);
  b.input({vehicle:6});room.tick();assert.equal(b.p.seat,3);
  room.disconnect(a.socket);assert.equal(v.seats[0],null);
  b.input({vehicle:3});room.tick();assert.equal(b.p.seat,0);
  b.input({vehicle:1});room.tick();assert.ok(!b.p.ride);
});

for (const primary of [0,wire.GL40]) test("server resolves passenger fire against enemy armor with slot "+primary,()=>{
  const room=new FpsRoom({map:"neorebirth",botFill:false});
  const a=join(room,1,primary),b=join(room,2),[v,h]=room.vehicles;
  near(a.p,v);a.input({vehicle:1});room.tick();a.input({vehicle:4});room.tick();
  Object.assign(h,{x:a.p.x+10,y:0,z:a.p.z,hp:20});
  near(b.p,h);b.input({vehicle:1});room.tick();
  a.input({yaw:-Math.PI/2});a.shoot(1,0);
  repeat(14,()=>room.tick());
  assert.ok(a.packets.some(e=>e?.event===wire.EVENTS.ARMOR));
  assert.ok(a.packets.some(e=>e?.event===wire.EVENTS.FRAG_EXPLODE && e.target===wire.BLAST.vehicle));
  assert.equal(h.hp,0);assert.equal(v.hp,500);assert.ok(!b.p.ride);
});

test("live simulation publishes confirmed seats to a late frame",()=>{
  const room=new LiveRoom({map:"neorebirth",mode:"tdm",targetPlayers:2});
  const p=room.match.list[0],v=room.match.vehicles[0];
  near(p,v);room.match.control(p,true);room.match.act(p,{...idle,vehicle:1});
  let frame;
  room.clients.set({}, {joined:true,full:true,socket:{bufferedAmount:0,send(bytes){frame=decodeFrame(new DataView(bytes.buffer));}}});
  room.publish([]);
  assert.equal(frame.vehicles[0].seats[0],p.id);
  const client=createMatch({world:neo,online:true,passive:true,first:p.id,size:1});
  client.fleet.sync(frame.vehicles);assert.equal(client.list[0].ride.id,v.id);
  client.step({[p.id]:{...idle,vehicle:1}});assert.equal(client.list[0].ride.id,v.id,"wait for authoritative exit");
});

test("gamepad X boards once, View cycles seats and normal X reload returns on foot",()=>{
  const win=new EventTarget(),doc=new EventTarget(),element=new EventTarget();
  const pad={id:"Xbox",buttons:Array.from({length:16},()=>({pressed:false}))};
  win.navigator={getGamepads:()=>[pad]};doc.defaultView=win;element.ownerDocument=doc;
  const input=createInput({element}),sample=(seat=-1)=>input.sample(TICK,{vehicle:{kind:"rover"},seat});
  pad.buttons[2].pressed=true;assert.equal(sample().vehicle,1);assert.equal(sample(0).vehicle,0);
  pad.buttons[2].pressed=false;sample(0);pad.buttons[8].pressed=true;assert.equal(sample(0).vehicle,2);
  pad.buttons[2].pressed=true;assert.ok(input.sample(TICK).buttons&BTN.reload);input.dispose();
});

test("chase camera pulls in before a wall, passenger view restores the weapon",()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(60,16/9,.05,900);
  const t=createTheatre({stage:{scene,camera},world:neo,high:false}),m=fixture(),p=m.list[0],[v]=m.vehicles;
  near(p,v);advance(m,1,{vehicle:1});t.attach(m,p.id);t.render(.1);
  const far=camera.position.z-v.z;
  v.z=-27;v.y=3;v.yaw=0;   // a roof hangs seven metres behind the hull
  t.render(1);
  assert.ok(neo.collision.clear(v.x,v.y+1.3,v.z,camera.position.x,camera.position.y,camera.position.z));
  assert.ok(Math.abs(camera.position.z-v.z)<far-.5);
  assert.equal(t.hands.scene.visible,false);
  advance(m,1,{vehicle:4});t.capture();t.render(.1);assert.equal(t.hands.scene.visible,true);
  t.dispose();
});

for (const managed of [true,false]) test((managed?"directory":"live")+" client drives, switches, fires and exits through the room",async t=>{
  const {createNetSession}=await import("../src/games/blockzero/netmatch.js");
  const {createDirectorySession}=await import("../src/games/blockzero/directory-match.js");
  let ms=1000;
  const options={room:managed?"bz_me_"+"b".repeat(32):"quick",mode:"tdm",map:"neorebirth",now:()=>ms};
  const server=new LiveRoom({...options,targetPlayers:2,botFill:false});
  class Link {
    constructor() {
      this.readyState=1; this.bufferedAmount=0;
      this.peer={bufferedAmount:0,send:bytes=>{
        const data=bytes.slice();
        queueMicrotask(()=>this.onmessage({data:data.buffer??data}));
      },close(){}};
      server.connect(this.peer);
      queueMicrotask(()=>{this.onopen();server.tick();});
    }
    send(bytes){server.receive(this.peer,bytes);}
    close(){server.disconnect(this.peer,1000,"",true);}
  }
  const connect=managed?createDirectorySession:createNetSession;
  const session=await connect({...options,url:"https://arcade.test",WebSocketImpl:Link,
    world:neo,profile:{name:"Rider",look:1,loadout:{primary:"bx14"}},voiceMode:"off",hash:"",wire});
  t.after(()=>session.close());
  const authority=managed?server:server.match;
  const p=managed?server.players.find(p=>p.id===session.id):authority.byId(session.id);
  const me=session.match.byId(session.id),v=authority.vehicles[0];
  near(p,v);
  async function tick(vehicle=0,cmd={}) {
    for (let i=0;i<(managed?4:2);i++) {
      ms+=1000/120;
      session.step({...idle,...cmd,vehicle:i?0:vehicle});
    }
    server.tick();
    await new Promise(setImmediate);
  }
  await tick(1);
  assert.equal(me.seat,0);
  for(let i=0;i<16;i++) await tick(0,{moveZ:1});
  assert.ok(v.z<40.6 && me.ride.z<40.7);
  await tick(4);
  assert.equal(me.seat,1);
  const ammo=()=>managed?p.mag:p.guns[0].mag,mag=ammo();
  await tick(0,{buttons:BTN.fire,yaw:-Math.PI/2});
  await tick();
  assert.equal(ammo(),mag-1);
  await tick(1);
  assert.ok(!me.ride && !p.ride);
  await tick();
  assert.ok(Math.hypot(me.x-p.x,me.y-p.y,me.z-p.z)<.3);
});

test("bots acquire occupied armor and route around the parked hull",()=>{
  const room=new FpsRoom({map:"neorebirth",mode:"tdm",targetPlayers:2,random:()=>.5});
  const a=join(room),v=room.vehicles[0],bot=room.players.find(q=>q!==a.p);
  near(a.p,v);a.input({vehicle:1});
  Object.assign(bot,{x:v.x,y:0,z:v.z+7,team:2});
  repeat(45,()=>room.tick());
  assert.ok(v.hp<500);
  assert.ok(!room.fleet.occupied(bot.x,bot.y,bot.z));
  assert.ok(a.packets.some(e=>e?.event===wire.EVENTS.ARMOR && e.actor===bot.id));
});

test("lagged server shots hit historical armor without rewinding the driver or a later spawn",()=>{
  const room=new FpsRoom({map:"neorebirth",botFill:false});
  const a=join(room,1),b=join(room,2),v=room.vehicles[0];
  near(b.p,v);
  Object.assign(a.p,{x:v.x,y:v.y,z:v.z+8});
  b.input({vehicle:1});room.tick();
  const seen=room.serverTick;
  Object.assign(v,{x:v.x+5});
  room.tick();
  const x=b.p.x;
  const shot={renderTick:seen,weaponSlot:0,ox:a.p.x,oy:a.p.y+1.62,oz:a.p.z,dx:0,dy:0,dz:-1};
  assert.ok(!room.fleet.trace(null,shot.ox,shot.oy,shot.oz,0,0,-1,12));
  assert.ok(room.shoot(a.p,shot));
  assert.ok(v.hp<500);
  assert.equal(b.p.x,x);assert.equal(v.x,2);
  repeat(32,()=>room.tick());
  assert.ok(!room.fleet.trace(null,shot.ox,shot.oy,shot.oz,0,0,-1,12,seen));
});

test("directory grenade dropped from the helicopter lands below the passenger",()=>{
  const room=new FpsRoom({map:"neorebirth",botFill:false}),a=join(room),v=room.vehicles[1];
  near(a.p,v);a.input({vehicle:1,buttons:BTN.jump});repeat(7,()=>room.tick());
  a.input({vehicle:4,buttons:BTN.frag,pitch:-1.4});room.tick();
  const [g]=room.frags;
  assert.ok(g && g.y<a.p.y-1);
  assert.ok(Math.hypot(g.x-a.p.x,g.z-a.p.z)<2);
  assert.ok(Math.abs(neo.collision.ground(g.x,g.y,g.z)-g.y)<.15);
});

test("keyboard seat requests coexist with held descent and release on dismount",()=>{
  const win=new EventTarget(),doc=new EventTarget(),element=new EventTarget();
  win.navigator={}; doc.defaultView=win; element.ownerDocument=doc;
  const input=createInput({element}),vehicle={air:true,kind:"heli"};
  const key=(code,on=true)=>win.dispatchEvent(Object.assign(new Event(on?"keydown":"keyup"),{code}));
  const read=(seat=0)=>input.sample(TICK,{vehicle,seat});
  read();key("KeyC");assert.ok(read().buttons&BTN.crouch);
  assert.equal(read().vehicle,0);key("KeyC",false);assert.equal(read().buttons,0);
  key("Tab");assert.equal(read().vehicle,2);key("Tab",false);
  key("Digit4");assert.equal(read(1).vehicle,6);key("Digit4",false);
  key("KeyC");assert.equal(read(3).vehicle,2);key("KeyC",false);
  key("KeyF");assert.equal(read(3).vehicle,1);key("KeyF",false);
  input.sample(TICK);key("KeyF");assert.ok(input.sample(TICK).buttons&BTN.melee);
  input.dispose();
});
