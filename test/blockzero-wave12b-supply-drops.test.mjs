import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { resurgenceMaps } from "../src/games/blockzero/maps/catalog.js";
import { createMatch, createSupplies, random, SUPPLY, TICK } from "../src/games/blockzero/sim.js";
import { createDirectorySession } from "../src/games/blockzero/directory-match.js";
import { supplyView } from "../src/games/blockzero/theatre.js";
import { createEffects } from "../src/games/blockzero/effects.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { FpsRoom } from "../worker/fps-room.js";
import * as wire from "../worker/fps-protocol.js";
import { cpuNow } from "./support/cpu-clock.mjs";

const map="neorebirth", mode="resurgence", hz=wire.TICK_RATE;
const roster=Array.from({length:8},(_,id)=>({id,bot:false,name:"Pilot "+id,loadout:{primary:"bx14",secondary:"m9"}}));
const local=(options={})=>createMatch({world:mapWorld(map),mode,roster,seed:17,...options});
const server=(options={})=>new FpsRoom({map,mode,random:random(17),now:()=>1000,targetPlayers:40,...options});
const place=(p,d,dx=0)=>Object.assign(p,{x:d.x+dx,y:d.groundY,z:d.z,vx:0,vy:0,vz:0,grounded:true,engaged:true});
function at(m,seconds) {
  if (m.players) { m.serverTick=Math.round(seconds*hz)-1; m.tick(); }
  else { m.tick=Math.round(seconds/TICK)-1; m.step(); }
}
function openSky(m,world) {
  assert.ok(m.drops.length>=2 && m.drops.length<=3);
  const col=world.collision;
  for (const d of m.drops) {
    const {x,groundY:y,z}=d;
    assert.ok(col.inside(x,z,1.5));
    assert.ok(Math.hypot(x-m.ring.x,z-m.ring.z)<m.ring.radius);
    assert.ok(Math.abs(col.ground(x,y,z,.3,.05,false)-y)<.01);
    assert.equal(col.blocked(x,y,z,1.45,1.9,.01),false);
    assert.equal(col.ceiling(x,y+.01,z,1.45),Infinity);
    assert.equal(col.raycast(x,y+.01,z,0,1,0,64,true,true,true),null);
  }
}

for (const id of resurgenceMaps) test(id+" has open landings on both clocks in BR and Resurgence",()=>{
  const world=mapWorld(id);
  for (const playlist of ["br","resurgence"]) {
    const room=server({map:id,mode:playlist});
    for (const p of room.players) p.isBot=false;
    for (const m of [local({world,mode:playlist}),room]) {
      at(m,21); assert.equal(m.drops.length,0);
      at(m,22); openSky(m,world);
      assert.equal(m.drops.length,2);
      const d=m.drops[0];
      assert.equal(d.state,"falling"); assert.equal(d.y,d.groundY+55);
      at(m,24); assert.equal(d.y,d.groundY+36);
      at(m,28); assert.equal(d.state,"ready"); assert.equal(d.y,d.groundY);
      if (!m.players) {
        const events=m.drain();
        for (const type of ["supplyInbound","supplyLanded"])
          assert.equal(events.filter(e=>e.type===type).length,2);
      }
      at(m,m.terms.seconds/4);
      assert.equal(m.ring.phase,2);
      openSky(m,world);
      assert.ok(m.drops.some(c=>c.state==="falling"));
      at(m,m.terms.seconds/4+6);
      assert.ok(m.drops.length<=3 && m.drops.every(d=>d.state==="ready"));
    }
  }
});

test("no drops in small arenas, non-battle modes, lobbies or sealed landing sites",()=>{
  for (const options of [{mode:"tdm"},{world:mapWorld("testsite")}]) {
    const m=local(options); at(m,22); assert.equal(m.drops.length,0);
  }
  const room=server({botFill:false}); at(room,25); assert.equal(room.drops.length,0);
  const m=local(), w=m.world;
  const roof=w.nav.nodes.find(n=>w.collision.raycast(n.x,n.y+.02,n.z,0,1,0,64,true,true,true));
  assert.ok(roof);
  const s=createSupplies(map,[roof,{x:150,y:0,z:0}],()=>w.collision,m.fleet,{ring:m.ring},hz,random(2),assert.fail);
  s.tick(22*hz);
  assert.equal(s.drops.length,0);
});

test("one nearby claimant restores both guns and utility, cuts every squad deadline and gets a six-second field loadout",()=>{
  const m=local({rules:{health:150}}), [me,a,b,c,foe,out]=m.list;
  at(m,22);
  const d=m.drops[0];
  place(me,d);
  assert.equal(m.claimSupply(me),false);
  at(m,28);
  for (const p of [a,b,c,out]) m.hurt(p,p,999,"gas");
  const enemyDeadline=out.redeployAt;
  c.redeployAt=m.tick+120;
  place(me,d,3.21); assert.equal(m.claimSupply(me),false);
  place(me,d,1); me.ride={}; assert.equal(m.claimSupply(me),false);
  me.ride=null; me.hp=20; me.frags=0; me.reloading=true;
  for (const g of me.guns) g.mag=g.reserve=0;
  m.drain();
  assert.equal(m.claimSupply(me),true);
  assert.equal(d.state,"claimed"); assert.equal(d.owner,0);
  assert.equal(me.score,150); assert.equal(me.hp,150);
  assert.equal(me.frags,2); assert.equal(me.reloading,false);
  for (const g of me.guns) { assert.equal(g.mag,g.stats.mag); assert.equal(g.reserve,g.stats.reserve); }
  assert.equal(me.overclock,8); assert.equal(me.shield,8);
  m.hurt(me,foe,50,"bx14"); assert.equal(me.hp,150);
  for (const q of [a,b]) { assert.equal(q.respawn,6); assert.equal(q.redeployAt,m.tick+720); }
  assert.ok(c.alive); assert.equal(out.redeployAt,enemyDeadline);
  assert.equal(m.claimSupply(me),false);
  place(foe,d); assert.equal(m.claimSupply(foe),false);
  assert.equal(m.drain().filter(e=>e.type==="supplyClaimed").length,1);
  assert.equal(m.fieldTime(me),6);
  assert.equal(m.equip(me,{primary:"koi9"}),true);
  assert.equal(me.guns[0].id,"koi9");
  place(me,d,4); assert.equal(m.fieldTime(me),0);
  place(me,d); place(foe,d,6);
  for (let i=0;i<720;i++) m.step();
  assert.equal(m.fieldTime(me),0); assert.equal(m.equip(me,{primary:"bx14"}),false);
  assert.equal(me.guns[0].id,"koi9"); assert.ok(a.alive && b.alive);
  for (let i=0;i<241;i++) m.step();
  assert.equal(me.overclock,0); assert.equal(me.shield,0); assert.ok(!m.drops.includes(d));
});

test("BR does not redeploy a teammate or advertise the Resurgence bonus",()=>{
  const m=local({mode:"br",squadSize:2}), [p,q]=m.list;
  at(m,22); at(m,28);
  m.hurt(q,q,999,"gas");
  place(p,m.drops[0]); assert.ok(m.claimSupply(p));
  assert.ok(!q.alive && q.eliminated);
  assert.equal(m.drain().find(e=>e.type==="supplyClaimed").squad,false);
});

const hello={type:wire.MSG_C2S_HELLO,team:0,name:"Echo",primary:0,secondary:4,operatorId:0};
function join(r,options={}) {
  const packets=[],socket={send(packet){packets.push(wire.decodePacket(packet));},close(){}};
  const send=data=>r.receive(socket,wire.encodePacket(data));
  r.connect(socket); send({...hello,...options});
  const p=r.clients.get(socket).player;
  let seq=0;
  return {p,packets,send,claim:()=>send({type:wire.MSG_C2S_INPUT,seq:++seq,weaponSlot:p.primary,vehicle:SUPPLY.action})};
}
test("supply frames round-trip with vehicles and reject conflicting actions and malformed trailers",()=>{
  const input=wire.encodePacket({type:wire.MSG_C2S_INPUT,weaponSlot:0,utility:2,vehicle:SUPPLY.action});
  assert.equal(wire.decodePacket(input).vehicle,SUPPLY.action);
  assert.equal(wire.decodePacket(input).utility,2);
  new Uint8Array(input)[17]|=4;
  assert.equal(wire.decodePacket(input),null);
  const r=server(), a=join(r);
  for (const q of r.players) q.isBot=false;
  at(r,22); at(r,28);
  place(a.p,r.drops[0]); a.claim(); r.tick();
  const snap=a.packets.at(-1), bytes=wire.encodePacket(snap), result=wire.decodePacket(bytes);
  assert.deepEqual(result.ring,snap.ring);
  assert.deepEqual(result.vehicles,snap.vehicles);
  const offset=wire.HEADER_BYTES+wire.ENTITY_BYTES*snap.combatants.length+wire.RING_BYTES;
  const raw=new Uint8Array(bytes);
  raw[offset+11]=raw[offset+1];
  assert.equal(wire.decodePacket(bytes),null,"duplicate crate id");
  raw[offset+11]=2; raw[offset+2]=255;
  assert.equal(wire.decodePacket(bytes),null,"private boost points to a closed crate");
  delete snap.ring.drops;
  assert.equal(wire.decodePacket(wire.encodePacket(snap),result).ring.drops,undefined);
  assert.equal(result.ring.fieldId,undefined);
});

test("temporary cover cannot obstruct a live parachute or the pod under it",()=>{
  const r=server(), {p}=join(r,{operatorId:2});
  for (const q of r.players) q.isBot=false;
  at(r,22);
  const d=r.drops[0];
  place(p,d); p.z+=2; p.yaw=0;
  assert.equal(r.ability(p),false);
  at(r,28); assert.equal(r.ability(p),false);
  r.drops.shift();
  assert.equal(r.ability(p),true,"the same position permits cover without a pod");
});

test("authority validates input, prevents duplicate awards, syncs culled frames, preserves old clients and bounds field swaps",()=>{
  const r=server(), a=join(r), b=join(r), legacy=join(r,{supplies:false}), p=a.p;
  for (const q of r.players) q.isBot=false;
  const team=r.players.filter(q=>q!==p && q.team===p.team), foe=r.players.find(q=>q.team!==p.team);
  at(r,22);
  const d=r.drops[0];
  assert.equal(a.packets.at(-1).ring.drops.length,2);
  assert.equal(legacy.packets.at(-1).ring.drops,undefined);
  assert.ok(legacy.packets.every(e=>e && !(e.event>=wire.EVENTS.SUPPLY_INBOUND)));
  place(p,d); a.claim(); r.tick(); assert.equal(p.score,0);
  at(r,28); place(p,d,5); a.claim(); r.tick(); assert.equal(p.score,0);
  for (const q of team.slice(0,2)) r.damage(null,q,999);
  const before=team.slice(0,2).map(q=>q.redeployAt);
  place(p,d); place(b.p,d);
  p.hp=32; p.mag=p.pistol=p.grenade=0; p.reloadEnd=r.serverTick+100;
  a.claim(); r.tick();
  assert.equal(p.hp,100); assert.equal(p.score,150); assert.equal(p.mag,p.stats.mag); assert.equal(p.pistol,p.sidearm.mag);
  assert.equal(p.grenade,2); assert.equal(p.reloadEnd,0); assert.equal(p.boostEnd-r.serverTick,8*hz-1);
  assert.equal(p.shieldEnd,p.boostEnd); assert.equal(p.fieldUntil-r.serverTick,6*hz-1);
  r.damage(foe,p,50); assert.equal(p.hp,100);
  for (let i=0;i<2;i++) assert.equal(team[i].redeployAt,before[i]-6*hz);
  const snap=a.packets.at(-1);
  assert.ok(snap.combatants.length<40); assert.equal(snap.vehicles.length,4);
  assert.equal(snap.ring.drops[0].owner,p.id);
  assert.equal(snap.ring.score,150); assert.equal(snap.ring.fieldId,d.id); assert.ok(snap.ring.shield);
  assert.equal(snap.ring.grenades,2); assert.equal(b.packets.at(-1).ring.fieldId,0);
  a.claim(); b.claim(); r.tick(); assert.equal(p.score,150); assert.equal(b.p.score,0);
  for (const [event,count] of [[wire.EVENTS.SUPPLY_INBOUND,2],[wire.EVENTS.SUPPLY_LANDED,2],[wire.EVENTS.SUPPLY_CLAIMED,1]])
    assert.equal(a.packets.filter(e=>e.event===event).length,count);
  const kit=primary=>a.send({type:wire.MSG_C2S_LOADOUT,primary,secondary:4,operatorId:0});
  kit(1); assert.equal(p.primary,1);
  place(p,d,5); kit(2); assert.equal(p.primary,1);
  place(p,d); r.serverTick=p.fieldUntil; kit(2); assert.equal(p.primary,1);
  r.serverTick=p.shieldEnd; r.damage(foe,p,10); assert.equal(p.hp,90);
  r.tick(); assert.ok(!r.drops.includes(d));
});

test("directory client follows the room through descent, claim and loadout without local awards",async t=>{
  const r=server();
  class Socket {
    constructor() {
      this.readyState=1; this.bufferedAmount=0;
      this.peer={bufferedAmount:0,send:packet=>{
        const bytes=packet.slice(0);
        queueMicrotask(()=>this.onmessage({data:bytes.buffer??bytes}));
      },close(){}};
      r.connect(this.peer); queueMicrotask(()=>this.onopen());
    }
    send(data) { r.receive(this.peer,data); if (wire.decodePacket(data)?.type===wire.MSG_C2S_HELLO) r.tick(); }
    close() { r.disconnect(this.peer,1000,"Leave",true); }
  }
  const session=await createDirectorySession({world:mapWorld(map),mode,map,room:"quick",url:"https://fps.local",voiceMode:"off",
    WebSocketImpl:Socket,profile:{name:"Pilot",loadout:{primary:"bx14",secondary:"m9"}},rules:{squadSize:4,botCount:39}});
  t.after(()=>session.close());
  const m=session.match, me=m.byId(session.id), p=r.players.find(q=>q.id===session.id);
  for (const q of r.players) q.isBot=false;
  // Let the 120 Hz view latch each server position at its normal 30 Hz cadence.
  const view=async()=>{
    await new Promise(resolve=>setImmediate(resolve));
    for(let i=0;i<Math.round(1/(hz*TICK));i++) session.step();
    return m.drain();
  };
  at(r,22); const events=await view();
  assert.equal(events.filter(e=>e.type==="supplyInbound").length,2);
  assert.equal(m.drops.length,2); assert.ok(Math.abs(m.drops[0].y-(55-9.5*(1/hz-TICK)))<1e-6);
  const d=r.drops[0];
  place(p,d); at(r,28); assert.ok((await view()).some(e=>e.type==="supplyLanded"));
  assert.equal(m.claimSupply(me),false); assert.equal(me.score,0);
  me.frags=0; me.guns[1].reserve=0;
  session.link.updateInput({vehicle:SUPPLY.action});
  r.tick();
  assert.ok((await view()).some(e=>e.type==="supplyClaimed"));
  assert.equal(me.score,150); assert.equal(me.frags,2); assert.ok(me.guns[1].reserve>0);
  assert.ok(me.shield>7.9 && me.overclock>7.9 && m.fieldTime(me)>5.9);
  session.loadout({primary:"koi9",secondary:"m9"},0); r.tick();
  assert.ok(!(await view()).some(e=>e.type==="supplyClaimed"));
  assert.equal(me.guns[0].id,"koi9"); assert.equal(p.primary,1);
});

test("the canopy, opening hinge and smoke reuse their batches and clear on claim",()=>{
  const m=local(), scene=new Scene(), pods=supplyView(scene), fx=createEffects({scene,rig:lightRig(),collision:m.world.collision,high:false});
  const [base,,lid,chute]=scene.children;
  const show=(dt=.016)=>{ pods.update(m.drops); fx.update(dt,{drops:m.drops}); };
  at(m,22); show();
  assert.equal(chute.count,2); assert.equal(base.count,2);
  const particles=fx.group.children[0].geometry, n=particles.instanceCount;
  const beams=fx.group.getObjectByName("Trails").geometry, lines=beams.instanceCount;
  at(m,28); show();
  assert.equal(chute.visible,false); assert.ok(particles.instanceCount>n);
  assert.equal(beams.instanceCount,lines+2);
  const closed=lid.instanceMatrix.array[5];
  for (const d of m.drops) { place(m.list[0],d); assert.ok(m.claimSupply(m.list[0])); }
  at(m,29); show(0); assert.equal(particles.instanceCount,n);
  assert.equal(beams.instanceCount,lines);
  assert.ok(lid.instanceMatrix.array[5]<closed);
  pods.dispose(); fx.dispose(); assert.equal(scene.children.length,0);
});

for (const [id,seed] of [["neorebirth",1],["coastalmeridian",8]]) test(id+" local Resurgence bots reach both kinds of vehicle under their own control",()=>{
  const m=createMatch({world:mapWorld(id),mode,seed,size:48}), driven=new Set();
  for (let i=0;i<20/TICK && driven.size<2;i++) {
    m.step(); m.events.length=0;
    const teams=new Set();
    for (const v of m.vehicles) if (v.seats[0]!=null) {
      assert.ok(m.byId(v.seats[0]).bot);
      assert.ok(!teams.has(v.team)); teams.add(v.team);
      driven.add(v.kind);
    }
  }
  assert.deepEqual(driven,new Set(["rover","heli"]));
  const car=m.vehicles.find(v=>v.seats[0]!=null), human=m.list[0];
  assert.equal(human.bot,false);
  Object.assign(human,{x:car.x+1,y:car.y,z:car.z,team:car.team,hp:100,alive:true});
  assert.ok(m.fleet.request(human,1));
  assert.equal(car.seats[0],human.id);
});

test("100-player Resurgence with authoritative supplies and a receiving client averages under 0.15 ms/tick",t=>{
  let ms=0,ticks=0,frames=0,active=0;
  for (let seed=1;seed<=3;seed++) {
    const room=server({targetPlayers:100,maxPlayers:100,random:random(seed)});
    const socket={send(bytes){if (bytes[0]===wire.MSG_S2C_SNAPSHOT) frames++;},close(){}};
    room.connect(socket); room.receive(socket,wire.encodePacket(hello));
    assert.equal(room.players.length,100);
    const start=cpuNow();
    for (let i=0;i<3600 && !room.ended;i++) {
      room.tick(); ticks++;
      if (room.drops.length) active++;
      for (const d of room.drops) if (!Number.isFinite(d.x+d.y+d.z+d.age)) assert.fail("invalid drop");
    }
    ms+=cpuNow()-start;
    for (const p of room.players) assert.ok(Number.isFinite(p.x+p.y+p.z+p.hp+p.pitch+p.yaw));
  }
  t.diagnostic(`${(ms/ticks).toFixed(5)} ms/tick over ${ticks} ticks, ${active} with drops, ${frames} snapshots`);
  assert.ok(active>0); assert.equal(frames,ticks); assert.ok(ms/ticks<.15);
});
