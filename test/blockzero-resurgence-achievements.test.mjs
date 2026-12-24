import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch, random } from "../src/games/blockzero/sim.js";
import { createDirectorySession } from "../src/games/blockzero/directory-match.js";
import { createNetSession } from "../src/games/blockzero/netmatch.js";
import { createProfile } from "../src/games/blockzero/profile.js";
import { createMedals, createBannerQueue } from "../src/games/blockzero/medals.js";
import { ACHIEVEMENTS, ACHIEVEMENT_XP, createTally } from "../src/games/blockzero/awards.js";
import { awardImpact } from "../src/games/blockzero/audio.js";
import { WIPE_XP } from "../src/games/blockzero/battle.js";
import { cleanRules, readRotation, rotationPacket, rulesForm } from "../src/games/blockzero/rules.js";
import { FpsRoom, wallDistance } from "../worker/fps-room.js";
import { LiveRoom } from "../worker/fps-live.js";
import { FpsDirectory } from "../worker/fps-directory.js";
import { mergeProfile } from "../worker/fps-profile.js";
import * as wire from "../worker/fps-protocol.js";

const world=mapWorld("testsite");
const mode="resurgence", HZ=wire.TICK_RATE, E=wire.EVENTS;
const hello={type:wire.MSG_C2S_HELLO,team:0,name:"Echo",primary:0,secondary:4};
function join(room,info={}) {
  const packets=[];
  const socket={send(bytes) {
    const packet=wire.decodePacket(bytes);
    assert.ok(packet);
    packets.push(packet);
  },close(){}};
  room.connect(socket);
  room.receive(socket,wire.encodePacket({...hello,...info}));
  return {packets,socket,player:room.clients.get(socket)?.player};
}
function local(squadSize=4,size=40) {
  const m=createMatch({world,mode,size,squadSize,rules:{friendlyFire:true}});
  for (const p of m.list) { p.brain=null; p.shield=0; }
  return m;
}
function server(squadSize=4) {
  const r=new FpsRoom({mode,squadSize,targetPlayers:40,rules:{friendlyFire:true}});
  // Hold fire so only scripted hits affect the assertions.
  for (const p of r.players) p.isBot=false;
  return r;
}
const advance=(n,step)=>{ for (let i=0;i<n;i++) step(); };

for (const size of [40,100]) for (const squadSize of [1,2,3,4]) test(size+" seats, squad size "+squadSize+" in both simulations",()=>{
  const m=createMatch({world,mode,size,rules:{squadSize}});
  const room=new FpsRoom({map:size>48?"neorebirth":"testsite",mode,squadSize,targetPlayers:size});
  const a=join(room), b=join(room,{name:"Bravo",team:2});
  for (const players of [m.list,room.players]) {
    assert.equal(players.length,size);
    const ordered=players.slice().sort((a,b)=>a.id-b.id);
    assert.equal(new Set(ordered.map(p=>p.team)).size,Math.ceil(size/squadSize));
    ordered.forEach((p,i)=>assert.equal(p.team,1+Math.floor(i/squadSize)));
  }
  assert.equal(a.player.team===b.player.team,squadSize>1);
  assert.equal(room.players.filter(p=>p.isBot).length,size-2);
  assert.equal(m.list.filter(p=>p.bot).length,size-1);
  room.tick();
  const snap=a.packets.at(-1);
  assert.equal(snap.combatants.length,size);
  assert.equal(snap.ring.squadSize,squadSize);
  assert.equal(snap.ring.alive,size);
  assert.equal(snap.ring.squads,Math.ceil(size/squadSize));
});

test("local redeploy at the exact deadline, two waiting seats, kill and assist reductions",()=>{
  const m=local(), [a,b,c,d,e,f,g]=m.list;
  m.hurt(a,b,500,"bx14");
  assert.equal(a.hp,100);
  m.hurt(a,e,100,"bx14"); m.hurt(b,e,100,"bx14");
  assert.equal(a.respawn,12);
  m.hurt(f,c,100,"bx14");
  assert.equal(a.respawn,8); assert.equal(b.respawn,8);
  m.hurt(g,d,10,"bx14"); m.hurt(g,m.list[8],100,"bx14");
  assert.equal(d.assists,1); assert.equal(a.respawn,6); assert.equal(b.respawn,6);
  assert.deepEqual(m.events.filter(e=>e.type==="redeployCut").map(e=>e.seconds),[4,4,2,2]);
  advance(719,()=>m.step());
  assert.equal(a.alive,false);
  m.step();
  for (const p of [a,b]) {
    assert.ok(p.alive && p.hp===100 && p.shield>0);
    assert.ok(Math.hypot(p.x,p.z)<m.ring.radius);
    assert.ok(!world.collision.blocked(p.x,p.y,p.z,.36,1.8));
    assert.ok(Math.hypot(p.x-c.x,p.z-c.z)<12);
  }
});

test("authoritative deadlines, assist credit, cuts, and in-ring spawn near living squad",()=>{
  const r=server(), [a,b,c,d,e,f,g]=r.players;
  const {packets}=join(r,{spectate:true});
  r.damage(b,a,200); assert.equal(a.hp,100);
  r.damage(e,a,100); r.damage(e,b,100);
  assert.equal(a.respawn,12*HZ);
  r.damage(c,e,10); r.damage(r.players[8],e,100);
  assert.equal(c.assists,1);
  assert.equal(a.respawn,10*HZ);
  r.damage(d,f,100);
  assert.equal(a.respawn,6*HZ); assert.equal(b.respawn,6*HZ);
  assert.deepEqual(packets.filter(p=>p.event===E.REDEPLOY_CUT).map(p=>p.value),[2,2,4,4]);
  assert.equal(packets.filter(p=>p.event===E.ASSIST).length,1);
  advance(6*HZ-1,()=>r.tick()); assert.equal(a.hp,0);
  r.tick();
  for (const p of [a,b]) {
    assert.equal(p.hp,100); assert.equal(p.respawn,0);
    assert.ok(Math.hypot(p.x,p.z)<r.ring.radius);
    assert.ok(Math.hypot(p.x-c.x,p.z-c.z)<12);
    assert.ok(!world.collision.blocked(p.x,p.y,p.z,.36,1.8));
  }
  assert.ok(g.hp);
});

test("last teammate down cancels outstanding timers and credits a single squad wipe",()=>{
  const r=server(), m=local();
  const {packets}=join(r,{spectate:true});
  for (const [players,kill] of [[m.list,(a,b)=>m.hurt(b,a,100,"bx14")],[r.players,(a,b)=>r.damage(a,b,100)]]) {
    const killer=players[4];
    for (const victim of players.slice(0,4)) kill(killer,victim);
    for (const victim of players.slice(0,4)) {
      assert.ok(victim.eliminated);
      assert.equal(victim.redeployAt,0);
    }
    assert.equal(killer.score,400+WIPE_XP);
    assert.equal(players[7].score,WIPE_XP);
    assert.equal(players[8].score,0);
  }
  assert.equal(packets.filter(p=>p.event===E.SQUAD_WIPE).length,1);
  assert.equal(m.events.filter(p=>p.type==="squadWipe").length,1);
  r.serverTick=12*HZ; r.tick();
  m.tick=12*120; m.step();
  assert.equal(r.players[0].hp,0); assert.equal(m.list[0].alive,false);
});

test("circles 1–3 grant 12/16/20 seconds, phase four closes pending and future redeploys",()=>{
  const m=local(), r=server();
  const {packets}=join(r,{spectate:true});
  for (const [i,delay] of [12,16,20,0].entries()) {
    const second=i*60;
    m.tick=second*120; m.step();
    r.serverTick=second*HZ; r.tick();
    m.list[0].shield=0; // Time jumps skip normal spawn protection decay.
    m.hurt(m.list[0],m.list[4],150,"bx14"); r.damage(r.players[4],r.players[0],150);
    assert.equal(m.ring.phase,i+1);
    assert.equal(r.ring.phase,i+1);
    assert.equal(m.list[0].respawn,delay);
    assert.equal(r.players[0].respawn,delay?r.serverTick+delay*HZ:0);
    if (i===2) {
      m.tick=179*120; m.step();
      r.serverTick=179*HZ; r.tick();
      m.hurt(m.list[1],m.list[4],150,"bx14"); r.damage(r.players[4],r.players[1],150);
    }
  }
  m.step();r.tick();
  assert.equal(r.ring.active,false);assert.equal(m.ring.active,false);
  assert.equal(m.events.filter(e=>e.type==="resurgenceDisabled").length,1);
  assert.equal(packets.filter(p=>p.event===E.RESURGENCE_DISABLED).length,1);
  assert.ok(r.players[1].eliminated && m.list[1].eliminated);
});

test("solo deaths and classic BR deaths are final, winning squads can have several survivors",()=>{
  for (const [playlist,size] of [[mode,1],["br",3],[mode,4]]) {
    const room=new FpsRoom({mode:playlist,squadSize:size,targetPlayers:40});
    const match=createMatch({world,mode:playlist,size:40,squadSize:size});
    const team=room.players[0].team;
    for (let i=size;i<40;i++) {
      const p=match.list[i];
      p.shield=0;
      match.hurt(p,match.list[0],100,"bx14"); room.damage(room.players[0],room.players[i],100);
      if (i===size && playlist==="br") assert.ok(p.eliminated && room.players[i].eliminated);
    }
    match.step();room.tick();
    assert.ok(match.finished && room.ended);
    assert.equal(match.winner,team); assert.equal(room.winner,team);
    assert.equal(room.ring.alive,size); assert.equal(match.ring.alive,size);
  }
});

test("public directory validates squad settings and keeps quickplay pools separate",async t=>{
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  const dir=new FpsDirectory({storage:{sql:{exec:(q,...args)=>db.prepare(q).all(...args)},getAlarm:async()=>0}});
  const post=(data,path="quickplay")=>dir.fetch(new Request("https://fps.local/v1/fps/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode,...data})}));
  for (const data of [{squadSize:5},{rules:{squadSize:1.5}},{maxPlayers:39},{maxPlayers:101}])
    assert.equal((await post(data,"servers")).status,422);
  const a=await (await post({squadSize:2,rules:{botCount:39}})).json();
  assert.equal(a.maxPlayers,40); assert.equal(a.rules.squadSize,2);
  assert.equal((await (await post({rules:{squadSize:2}})).json()).roomId,a.roomId);
  assert.notEqual((await (await post({rules:{squadSize:4}})).json()).roomId,a.roomId);
  assert.ok(a.joinUrl.includes("mode=resurgence"));
  assert.ok(!cleanRules({squadSize:"2"}));
  assert.equal(readRotation(rotationPacket({mode,map:"testsite",difficulty:"standard"})).mode,mode);
  const form=rulesForm({},99,mode);
  assert.match(form,/>40<\/option>/); assert.match(form,/>100<\/option>/);
  assert.doesNotMatch(form,/friendlyFire|respawn/);
});

test("combat medals chain, reset on death, and stay out of the career protocol",()=>{
  const got=[], medal=createMedals((name,points)=>got.push([name,points]));
  for (let i=1;i<=5;i++) medal({type:"kill",id:1,target:2,head:i===1,first:i===1,streak:i,far:i===2?42:5,slide:i===1},1,3,i);
  medal({type:"kill",id:2,target:1},1,3,5.5);
  medal({type:"kill",id:1,target:2},1,3,6);
  medal({type:"squadWipe",team:4},1,3,6);
  medal({type:"squadWipe",team:3,points:WIPE_XP},1,3,6);
  medal({type:"resurgenceDisabled",survived:true},1,3,7);
  assert.deepEqual(got.map(([name])=>name),["FIRST BLOOD","HEADSHOT","SLIDE KILL","DOUBLE KILL","LONGSHOT","TRIPLE KILL","MEGA KILL","BLOODTHIRSTY (5 STREAK)","SQUAD WIPE","RESURGENCE SURVIVOR"]);
  assert.equal(got.at(-2)[1],WIPE_XP);
  const ids=ACHIEVEMENTS.map(a=>a.id);
  assert.ok(ids.length>0 && ids.length<=48); assert.equal(new Set(ids).size,ids.length);
  assert.deepEqual(mergeProfile(null,{achievements:ids}).achievements,ids);
  assert.equal(mergeProfile(null,{achievements:["HEADSHOT"]}),null);
});

test("a GL-40 squad wipe credits the kill, assist and redeploy cut in a 100-seat room",()=>{
  const map={id:"testsite",width:80,depth:80,boxes:[],hardpoints:[],spawns:[[0,0,0]]};
  const room=new FpsRoom({map,mode,squadSize:2,targetPlayers:100});
  const {packets}=join(room,{spectate:true});
  for (const p of room.players) Object.assign(p,{x:25,z:20,y:0,grounded:true,isBot:false});
  const [shooter,mate,target,partner]=room.players.slice(-4);
  room.equip(shooter,{primary:wire.GL40,secondary:4,attachments:0,secondaryAttachments:0,operatorId:0});
  Object.assign(shooter,{x:0,z:0}); Object.assign(target,{x:0,z:10});
  room.damage(target,mate,100);
  room.damage(room.players[2],target,10);
  room.damage(shooter,partner,100);
  const deadline=mate.redeployAt;
  packets.length=0;
  assert.ok(room.shoot(shooter,{weaponSlot:wire.GL40,seq:9,ox:0,oy:1.62,oz:0,dx:0,dy:0,dz:1}));
  advance(15,()=>room.tick());
  for (const type of [E.PROJECTILE,E.FRAG_EXPLODE,E.HIT_CONFIRM,E.KILL,E.ASSIST,E.SQUAD_WIPE,E.REDEPLOY_CUT])
    assert.equal(packets.filter(p=>p.event===type).length,1);
  const kill=packets.find(p=>p.event===E.KILL);
  assert.equal(kill.blast,wire.BLAST.gl40); assert.equal(kill.streak,2);
  assert.equal(mate.redeployAt,deadline-4*HZ); assert.equal(partner.redeployAt,0);
  assert.equal(shooter.score,200+WIPE_XP);
  const unlocked=[], tally=createTally(shooter.id,{stats:{kills:9}},id=>unlocked.push(id));
  tally.event({type:"kill",id:kill.actor,target:kill.target,weapon:"gl40",streak:kill.streak});
  assert.deepEqual(unlocked,["signal"]);
  assert.equal(tally.stats.frags,0);
  assert.ok(Object.values(tally.stats).every(Number.isFinite));
});

test("live unlocks notify once, career bonuses are credited once and the banner queue serializes sounds",()=>{
  const p=createProfile(), got=[];
  const tally=createTally(1,p.data,id=>got.push(id));
  advance(11,()=>tally.event({type:"kill",id:1,target:2,weapon:"bx14"}));
  assert.deepEqual(got,["signal"]);
  assert.deepEqual(p.award({stats:tally.stats,xp:100,bonus:ACHIEVEMENT_XP}),["arrival","signal"]);
  assert.deepEqual(p.award({stats:tally.stats,xp:100,bonus:ACHIEVEMENT_XP}),[]);
  assert.equal(p.data.xp,200+2*ACHIEVEMENT_XP); p.dispose();
  const shows=[], q=createBannerQueue(card=>shows.push(card?.cue));
  q.push({cue:"medal"});q.push({cue:"unlock"});q.push({cue:"rankup"});
  assert.deepEqual(shows,["medal"]);
  q.next();q.next();q.next();
  assert.deepEqual(shows,["medal","unlock","rankup",undefined]);
  assert.equal(q.current,null);
});

test("award impacts are distinct, bounded, non-silent Web Audio buffers",()=>{
  const ctx={createBuffer:(channels,n,rate)=>{
    assert.equal(channels,1); assert.equal(rate,24000);
    const data=new Float32Array(n);
    return {getChannelData:()=>data};
  }};
  const sizes=new Set();
  for (const cue of ["medal","unlock","rankup"]) {
    const pcm=awardImpact(ctx,cue).getChannelData(0);
    assert.ok(pcm.some(x=>Math.abs(x)>.4));
    assert.ok(pcm.every(x=>Math.abs(x)<1));
    assert.ok(Math.abs(pcm.at(-1))<.001);
    sizes.add(pcm.length);
  }
  assert.equal(sizes.size,3);
});

for (const managed of [false,true]) test((managed?"directory":"short code")+" client retains its seat through redeploy and rotation",async t=>{
  const code=managed?"bz_me_"+"a".repeat(32):"delta";
  const room=new LiveRoom({mode,room:code,squadSize:managed?2:4,targetPlayers:40});
  class Socket {
    constructor() {
      this.bufferedAmount=0;
      this.readyState=1;
      this.peer={bufferedAmount:0,send:packet=>{
        const data=packet.slice(0);
        queueMicrotask(()=>this.onmessage({data:data.buffer??data}));
      },close:()=>{}};
      room.connect(this.peer);
      queueMicrotask(()=>this.onopen());
    }
    send(data) {
      room.receive(this.peer,data);
      if (wire.decodePacket(data)?.type===wire.MSG_C2S_HELLO) room.tick();
    }
    close() {room.disconnect(this.peer,1000,"Leave match",true);}
  }
  const profile=createProfile();
  t.after(()=>profile.dispose());
  const connect=managed?createDirectorySession:createNetSession;
  const session=await connect({world,mode,url:"https://fps.local",room:code,map:"testsite",
    WebSocketImpl:Socket,profile:profile.data,rules:{squadSize:2,botCount:39}});
  t.after(()=>session.close());
  const tick=async()=>{room.tick();await new Promise(resolve=>setImmediate(resolve));};
  assert.equal(session.match.mode,mode);
  assert.equal(session.match.squadSize,2);
  assert.equal(session.match.list.length,40);
  const mine=room.players.find(p=>p.id===session.id);
  const friend=room.players.find(p=>p!==mine && p.team===mine.team);
  const foe=room.players.find(p=>p.team!==mine.team);
  for (const p of room.players) p.isBot=false;
  const me=session.match.byId(session.id);
  assert.equal(me.team,session.match.byId(friend.id).team);
  room.damage(foe,mine,100);
  await tick();
  assert.equal(session.spectate,false);
  assert.equal(me.alive,false);assert.equal(Math.ceil(me.respawn),12);
  room.damage(friend,foe,100);
  await tick();
  assert.equal(Math.ceil(me.respawn),8);
  assert.ok(session.match.drain().some(e=>e.type==="redeployCut" && e.seconds===4));
  room.serverTick=mine.redeployAt-1;
  await tick();
  assert.ok(me.alive); assert.equal(session.id,mine.id);
  assert.equal(session.status,"connected");
  session.step({yaw:0,pitch:0,moveX:1,moveZ:0,slot:0,buttons:0});
  assert.ok(mine.input.moveX>.9);
  room.damage(foe,mine,100);room.damage(foe,friend,100);
  await tick();
  assert.ok(session.spectate && me.eliminated);
  assert.equal(session.id,mine.id);
  room.finish(foe.team);
  await tick();
  assert.ok(session.match.finished);
  assert.equal(session.link.rotation.squadSize,2);
  session.link.nextMatch({...session.link.rotation,squadSize:3},true);
  await tick();
  assert.equal(session.match.squadSize,3);
  assert.equal(session.match.list.length,40);
  assert.ok(session.match.byId(mine.id).alive && !session.spectate);
  assert.equal(session.id,mine.id);
});

test("a third kill redeploys immediately and a dead assister cannot reduce the wait",()=>{
  for (const m of [local(),server()]) {
    const [a,b,c,d,e,f,g,h,i]=m.list??m.players;
    const hit=(p,q,hp=100)=>m.list?m.hurt(q,p,hp,"bx14"):m.damage(p,q,hp);
    hit(a,f,5); hit(e,a); hit(e,b); hit(i,f);
    assert.equal(a.assists,1);
    assert.equal(a.redeployAt,m.list?12*120:12*HZ);
    hit(c,g); hit(d,h);
    assert.equal(a.hp,0);
    hit(c,e);
    assert.equal(a.hp,100); assert.equal(b.hp,100);
    assert.equal(b.redeployAt,0);
  }
});

test("last redeploy stays inside circle three on every map with the anchor in gas",()=>{
  for (const map of wire.FPS_MAPS) {
    const w=mapWorld(map), room=new FpsRoom({mode,map,squadSize:2,targetPlayers:40});
    const m=createMatch({world:w,mode,squadSize:2,size:40});
    // Large maps run a longer storm. Go down 21 s before circle three ends, so the 20 s wait just fits.
    const down=room.terms.seconds*.75-21;
    assert.equal(m.terms.seconds,room.terms.seconds,map);
    for (const sim of [room,m]) {
      const [p,mate,enemy]=sim.players??sim.list;
      Object.assign(mate,{x:25,z:0});
      if (sim===room) {
        for (const q of room.players) q.isBot=false;
        room.serverTick=down*HZ;room.tick();
        room.damage(enemy,p,100);
        room.serverTick=p.redeployAt-1;room.tick();
      } else {
        for (const q of m.list) { q.brain=null; q.shield=0; }
        m.tick=down*120;m.step();
        m.hurt(p,enemy,100,"bx14");
        m.tick=p.redeployAt-1;m.step();
      }
      assert.equal(sim.ring.phase,3);
      assert.equal(p.hp,100);
      assert.ok(Math.hypot(p.x,p.z)<sim.ring.radius,map);
      assert.ok(!w.collision.blocked(p.x,p.y,p.z,.36,1.8),map);
    }
  }
});

test("a complete ring collapse leaves a single winning squad even without gunfire",()=>{
  const m=local(), room=server();
  m.tick=240*120-1; m.step();
  room.serverTick=240*HZ-1; room.tick();
  for (const sim of [m,room]) {
    assert.ok(sim.ended || sim.finished);
    assert.equal(sim.ring.squads,1);
    assert.ok(sim.ring.alive>0);
    assert.ok((sim.players??sim.list).filter(p=>p.hp).every(p=>p.team===sim.winner));
  }
});

test("interest culling includes distant squadmates and preserves authoritative counts",()=>{
  const r=new FpsRoom({mode,squadSize:4,targetPlayers:100,map:"coastalmeridian"});
  const {player,packets}=join(r);
  const ally=r.players.find(q=>q.team===player.team && q!==player);
  const enemy=r.players.find(q=>q.team!==player.team);
  r.tick();
  Object.assign(player,{x:-40,z:0});Object.assign(ally,{x:40,z:0});Object.assign(enemy,{x:40,z:1});
  r.tick();
  let snapshot=packets.at(-1);
  assert.ok(snapshot.combatants.some(p=>p.id===ally.id));
  assert.ok(!snapshot.combatants.some(p=>p.id===enemy.id));
  assert.equal(snapshot.ring.alive,100);assert.equal(snapshot.ring.squads,25);
  r.damage(enemy,player,100);r.tick();
  snapshot=packets.at(-1);
  assert.equal(snapshot.ring.waitTicks,HZ*12-1);
  assert.equal(snapshot.ring.alive,99);
  assert.ok(snapshot.combatants.some(p=>p.id===player.id && !p.hp));
  assert.ok(snapshot.combatants.some(p=>p.id===enemy.id));
});

test("grid ray distances match exact collision scans, including cover and axial shots",()=>{
  const r=new FpsRoom({mode,map:"coastalmeridian"}), rnd=random(203);
  const full={boxes:r.map.boxes};
  for (let i=0;i<1000;i++) {
    if (i===980) r.map.boxes.push([-1,0,-4,1,2,4]);
    const yaw=rnd()*Math.PI*2, ray=[(rnd()-.5)*100,rnd()*5,(rnd()-.5)*64,
      i%5?Math.cos(yaw):0,rnd()-.5,i%7?Math.sin(yaw):0,rnd()*150];
    assert.equal(wallDistance(r.map,...ray),wallDistance(full,...ray));
  }
});

test("100-combatant server tick budget under live combat and sustained targeting",t=>{
  const config={map:"neorebirth",mode,squadSize:4,targetPlayers:100};
  for (const sustained of [false,true]) {
    const room=new FpsRoom({...config,random:random(77)});
    let frames=0;
    if (sustained) {
      // Keep all shooters alive, including the busiest part of the firefight.
      // No snapshots use these artificial health values.
      for (const p of room.players) p.hp=1e7;
    } else {
      const peer={send(packet){if(packet[0]===wire.MSG_S2C_SNAPSHOT) frames++;},close(){}};
      room.connect(peer);room.receive(peer,wire.encodePacket(hello));
    }
    assert.equal(room.players.length,100);
    advance(30,()=>room.tick());
    const n=sustained?450:150, start=performance.now();
    advance(n,()=>room.tick());
    const avg=(performance.now()-start)/n;
    t.diagnostic((sustained?"100 sustained shooters":"99 bots and one player with snapshots")+" "+avg.toFixed(4)+" ms/tick");
    assert.ok(!room.ended);
    if (sustained) assert.equal(room.ring.alive,100);
    else { assert.equal(frames,n+30); assert.ok(room.ring.alive<100); }
    assert.ok(avg<1.5);
  }
});
