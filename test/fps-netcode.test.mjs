import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import * as w from "../worker/fps-protocol.js";
import { FpsRoom, modes, maps, collisionMap, weaponStats, handleFps, hitDistance, wallDistance, movePlayer } from "../worker/fps-room.js";
import { FpsProfile, mergeProfile } from "../worker/fps-profile.js";
import { createFpsNetClient, createPredictor, createRemoteBuffer, fpsDestination, fpsInvite,
  privateRoomCode, createFpsProfileClient } from "../src/games/blockzero/net.js";

const seed=()=>{ let x=42; return ()=>((x=Math.imul(1664525,x)+1013904223)>>>0)/4294967296; };
const hello={type:w.MSG_C2S_HELLO,name:"Taro",primary:0,secondary:4,team:0,spectate:false};
const input={type:w.MSG_C2S_INPUT,seq:1,clientTick:2,moveX:1,moveZ:-1,yaw:-2.5,pitch:1,buttons:255,weaponSlot:0};
const ray={type:w.MSG_C2S_SHOT,seq:1,renderTick:0,ox:0,oy:1.62,oz:0,dx:0,dy:0,dz:1,weaponSlot:0};
const arena={id:"testsite",width:40,depth:40,boxes:[],hardpoints:[[0,0,0],[-5,0,0],[5,0,0]],spawns:[[0,0,-8],[0,0,8]]};
function socket(room,packet=hello) {
  const s={packets:[],send(bytes){ this.packets.push(w.decodePacket(bytes)); },close(code){ this.code=code; }};
  room.connect(s);
  room.receive(s,w.encodePacket(packet));
  s.welcome=s.packets.find(p=>p?.type===w.MSG_S2C_WELCOME);
  s.player=room.clients.get(s)?.player;
  return s;
}
function duel(options={}) {
  const room=new FpsRoom({map:arena,targetPlayers:2,random:seed(),...options});
  const a=socket(room), b=socket(room);
  Object.assign(a.player,{x:0,y:0,z:0});
  Object.assign(b.player,{x:0,y:0,z:10});
  room.tick();
  return {room,a,b};
}
const times=(n,fn)=>{ for(let i=0;i<n;i++) fn(i); };

test("binary frames have fixed little-endian offsets, reusable views, and bounded UTF-8",()=>{
  const frame=w.encodePacket({...input,seq:0x01020304});
  assert.equal(frame.byteLength,18);
  assert.deepEqual([...new Uint8Array(frame,1,4)],[4,3,2,1]);
  assert.equal(new DataView(frame).getInt16(11,true),-25000);
  const out={};
  assert.equal(w.decodePacket(new DataView(frame),out),out);
  assert.deepEqual(out,{...input,seq:0x01020304});
  const shot=w.encodePacket(ray);
  assert.equal(shot.byteLength,34);
  assert.deepEqual(w.decodePacket(shot),{...ray,oy:Math.fround(ray.oy)});
  const name="🍱".repeat(6);
  const join=w.encodePacket({...hello,name,attachments:0x489});
  assert.equal(join.byteLength,31);
  assert.equal(w.decodePacket(join).name,"🍱".repeat(5));
  assert.equal(w.decodePacket(join).attachments,0x489);
  const roster=Array.from({length:100},(_,i)=>({id:i+1,name:"Agent"+i}));
  const welcome={type:w.MSG_S2C_WELCOME,playerId:42,team:2,serverTick:500,tickRate:30,
    mapId:"depot",mode:"br",roomCode:"lobby",resumeToken:"a".repeat(32),roster};
  assert.deepEqual(w.decodePacket(w.encodePacket(welcome)),welcome);
  for (const event of Object.values(w.EVENTS)) {
    const data=w.encodePacket({type:w.MSG_S2C_EVENT,event,actor:10,target:11,value:21,seq:17,x:1,y:2,z:3,roster});
    const decoded=w.decodePacket(data);
    assert.equal(decoded.event,event);
    if (event===w.EVENTS.ROSTER_UPDATE) assert.deepEqual(decoded.roster,roster);
    else assert.equal(data.byteLength,event===w.EVENTS.FRAG_EXPLODE?22:10);
  }
  for (const n of [2,12,24,100]) {
    const combatants=Array.from({length:n},(_,i)=>({id:i+1,team:0,flags:7,weapon:2,hp:90,
      x:2,y:1,z:0,yaw:-1,pitch:.5,kills:99,deaths:3,streak:5,tier:2,ammo:8}));
    const frame=w.encodePacket({type:w.MSG_S2C_SNAPSHOT,combatants,serverTick:300,ackSeq:12,
      ring:n===100?{x:1,z:2,radius:30}:null});
    assert.equal(frame.byteLength,18+28*n+(n===100?12:0));
    assert.deepEqual(w.decodePacket(frame).combatants,combatants);
  }
});

test("binary decoder safely rejects malformed, truncated, oversized and arbitrary packets",()=>{
  for (const p of [input,hello,ray,{type:w.MSG_C2S_RESUME,resumeToken:"1".repeat(32)},
    {type:w.MSG_S2C_SNAPSHOT,combatants:[{id:1,x:1,y:0,z:1}]}]) {
    const bytes=w.encodePacket(p);
    times(bytes.byteLength,i=>assert.equal(w.decodePacket(bytes.slice(0,i)),null));
    assert.equal(w.decodePacket(new Uint8Array(bytes.byteLength+1).fill(0)),null);
  }
  for (const p of [{...ray,dx:NaN},{...ray,oz:Infinity},{...ray,dz:0},{...hello,team:3},
    {...hello,attachments:0x3000},{...hello,primary:6},{...input,weaponSlot:5},{...input,pitch:2},
    {type:w.MSG_S2C_SNAPSHOT,combatants:[{id:2,x:1,y:0,z:1},{id:2,x:1,y:0,z:1}]}])
    assert.equal(w.decodePacket(w.encodePacket(p)),null);
  const bad=new Uint8Array(w.encodePacket(hello)); bad[11]=255;
  for (const v of [bad,new ArrayBuffer(5000),null,{},new ArrayBuffer(3).transfer(0),"text"]) assert.equal(w.decodePacket(v),null);
  const random=seed();
  times(10000,i=>{
    const bytes=new Uint8Array(random()*120);
    for(let j=0;j<bytes.length;j++) bytes[j]=Math.floor(random()*256);
    bytes[0]=i%20;
    const p=w.decodePacket(bytes);
    if (p) assert.equal(p.type,i%20);
  });
});

test("five ticks of rewind at 150 ms hit moving heads, current rays miss, walls occlude",()=>{
  for (const [lag,wall,expectHit] of [[5,false,true],[0,false,false],[5,true,false],[30,false,true],[31,false,false]]) {
    const {room,a,b}=duel({map:{...arena,boxes:wall?[[-1,0,4,1,3,5]]:[]}});
    b.player.input.moveX=1; b.player.input.buttons=w.BUTTONS.sprint;
    times(Math.max(5,lag),()=>room.tick());
    assert.ok(b.player.x>.6);
    room.receive(a,w.encodePacket({...input,moveX:0,moveZ:0,buttons:1}));
    room.receive(a,w.encodePacket({...ray,renderTick:lag?1:room.serverTick}));
    assert.equal(b.player.hp<100,expectHit);
    assert.equal(a.packets.some(p=>p.event===w.EVENTS.HEADSHOT),expectHit);
    const hp=b.player.hp;
    room.receive(a,w.encodePacket(ray));
    assert.equal(b.player.hp,hp,"repeated sequence rejected");
  }
  assert.equal(wallDistance({boxes:[[-1,0,2,1,2,3]]},0,1,0,0,0,1),2);
  const hit={};
  assert.ok(Math.abs(hitDistance(0,1,-5,0,0,1,false,hit)-4.69)<.0001);
  assert.equal(hit.head,false);
  assert.equal(hitDistance(0,1.64,-5,0,0,1,true,hit),Infinity);
  assert.ok(Number.isFinite(hitDistance(0,4,0,0,-1,0,false,hit)));
  assert.equal(hit.head,true);
});

test("movement is tick capped, climbs both staircases, collides, slides and jumps",()=>{
  const p={x:0,y:0,z:0,grounded:true};
  const move={moveX:1,moveZ:1,buttons:8};
  movePlayer(p,move,arena);
  assert.ok(Math.hypot(p.x,p.z)<=7.9/30+.0001);
  movePlayer(p,{...move,buttons:24},arena);
  assert.ok(p.slide && p.crouch);
  times(40,()=>movePlayer(p,{},arena));
  movePlayer(p,{buttons:4},arena);
  assert.ok(p.y>0);
  times(40,()=>movePlayer(p,{},arena));
  assert.equal(p.y,0);
  for (const [id,x,z,y] of [["depot",7,12,2.8],["skydeck",0,12.5,3]]) {
    Object.assign(p,{x,z,y:0});
    times(40,()=>movePlayer(p,{moveZ:-1},maps[id]));
    assert.equal(p.y,y);
  }
  Object.assign(p,{x:0,y:0,z:0});
  times(60,()=>movePlayer(p,{moveZ:1},{...arena,boxes:[[-2,0,2,2,2,3]]}));
  assert.ok(p.z<1.7);
});

test("Gunsmith enforces compatible IDs, magazine, reload, suppressor and ammo/cadence",()=>{
  assert.equal(weaponStats(6,1),null);
  assert.equal(weaponStats(0,0x100),null);
  assert.equal(weaponStats(0,0x200).mag,41);
  assert.ok(weaponStats(0,0x400).reloadTicks<weaponStats(0).reloadTicks);
  for (const bits of [0,0x208]) {
    const room=new FpsRoom({targetPlayers:2,map:arena});
    const a=socket(room,{...hello,attachments:bits}), b=socket(room);
    const p=a.player;
    const s={...ray,ox:p.x,oz:p.z};
    const mag=p.mag;
    assert.equal(room.shoot(p,{...s,ox:5}),false);
    assert.equal(room.shoot(p,s),true);
    assert.equal(room.shoot(p,s),false);
    assert.equal(p.mag,mag-1);
    assert.equal(p.radar>0,!bits);
    room.reload(p);
    assert.ok(p.reloadEnd);
    times(69,()=>room.tick());
    assert.equal(p.mag,mag);
    const change=w.encodePacket({type:w.MSG_C2S_LOADOUT,primary:3,secondary:4,attachments:0x409});
    room.receive(a,change);
    assert.equal(p.primary,0);
    room.damage(b.player,p,100); room.receive(a,change);
    assert.equal(p.primary,3);
    assert.ok(p.stats.suppressed);
  }
});

test("grenade and melee edges are authoritative and deaths reset on arena respawn",()=>{
  const {room,a,b}=duel();
  room.receive(a,w.encodePacket({...input,buttons:64,moveX:0,moveZ:0,yaw:Math.PI}));
  times(79,()=>room.tick());
  assert.equal(b.player.hp,0); assert.equal(a.player.kills,1);
  assert.ok(a.packets.some(p=>p.event===w.EVENTS.FRAG_EXPLODE));
  times(91,()=>room.tick());
  assert.equal(b.player.hp,100);
  b.player.z=1; b.player.yaw=Math.PI;
  room.receive(a,w.encodePacket({...input,seq:2,buttons:128,moveX:0,moveZ:0,yaw:Math.PI}));
  room.tick();
  assert.equal(b.player.hp,0);
  assert.equal(a.player.kills,2);
});

test("bot yield, full seats, spectator, 20 s grace, token rotation, backfill and idle expiry",()=>{
  let now=0;
  const room=new FpsRoom({targetPlayers:12,maxPlayers:12,now:()=>now});
  assert.ok(room.players.every(p=>p.isBot));
  const watch=socket(room,{...hello,spectate:true});
  assert.equal(watch.welcome.playerId,0);
  const humans=Array.from({length:12},()=>socket(room));
  assert.equal(room.players.filter(p=>p.team===2).length,6);
  assert.equal(room.players.filter(p=>p.isBot).length,0);
  assert.equal(socket(room).code,4003);
  const a=humans[0], token=a.welcome.resumeToken;
  Object.assign(a.player,{kills:7,deaths:3,streak:4,x:9,z:5});
  room.disconnect(a);
  now=19999; room.expire();
  const resume={type:w.MSG_C2S_RESUME,resumeToken:token}, s=socket(room,resume);
  assert.equal(s.player,a.player); assert.notEqual(s.welcome.resumeToken,token);
  assert.deepEqual([s.player.kills,s.player.deaths,s.player.streak,s.player.x,s.player.z],[7,3,4,9,5]);
  assert.equal(socket(room,resume).code,4001);
  room.disconnect(s); now+=20000; room.expire();
  assert.equal(room.players.length,12);
  assert.equal(room.players.filter(p=>p.isBot).length,1);
  for (const c of room.clients.values()) room.disconnect(c.socket);
  now+=900001; room.expire();
  assert.equal(room.sessions.size,0); assert.equal(room.players.length,0);
});

test("packet rate, origin, route, HTTP upgrade and heartbeat guards",async()=>{
  const room=new FpsRoom({now:()=>0});
  const a=socket(room);
  const ping=w.encodePacket({type:w.MSG_C2S_PING,timestamp:123});
  room.receive(a,ping);
  assert.equal(a.packets.at(-1).timestamp,123);
  times(101,()=>room.receive(a,ping)); assert.equal(a.code,4008);
  const request=(path,headers={})=>new Request("https://site.test/v1/fps/"+path,{headers:{Origin:"https://play.test",...headers}});
  const trusted=new Set(["https://play.test"]);
  assert.equal((await handleFps(request("depot/tdm/x"),{},new Set())).status,403);
  assert.equal((await handleFps(request("depot/other/x"),{},trusted)).status,404);
  assert.equal((await handleFps(request("depot/tdm/x"),{},trusted)).status,426);
  assert.equal((await handleFps(request("depot/tdm/x",{Upgrade:"websocket"}),
    {WRITES:{limit:async()=>({success:false})}},trusted)).status,429);
});

test("unacknowledged prediction replay and smooth small corrections",()=>{
  const client=createPredictor(arena), local={x:0,y:0,z:0,grounded:true};
  times(5,i=>client.predict(local,{...input,seq:i+1,moveZ:0,buttons:0}));
  const before=local.x;
  client.reconcile(local,3,{x:3*5.6/30-.1,y:0,z:0});
  assert.equal(client.pending,2);
  assert.ok(Math.abs(local.x-(before-.028))<.00001);
  client.reconcile(local,5,{x:6,y:0,z:0});
  assert.equal(local.x,6);
  assert.equal(client.pending,0);
  times(160,i=>client.predict(null,{...input,seq:i+6}));
  assert.equal(client.pending,128);
});

test("80 ms remote interpolation at 120 FPS, yaw wrap, jitter fallback and sparse updates",()=>{
  const buffer=createRemoteBuffer();
  const actor=(id,x,yaw)=>({id,x,y:0,z:0,yaw,pitch:0,hp:100,flags:1});
  buffer.push({combatants:[actor(1,1,0),actor(2,0,3.1),actor(3,4,1)]},0,1);
  buffer.push({combatants:[actor(2,1,-3.1)]},1000/30,1);
  times(5,i=>{
    const list=buffer.sample(80+i*1000/120);
    assert.equal(list.length,2);
    assert.ok(Math.abs(list[0].x-i*.25)<.00001);
    assert.ok(Math.abs(list[0].yaw)>3);
    assert.equal(list[1].x,4);
  });
  assert.ok(buffer.sample(135)[0].x>1);
  assert.ok(buffer.sample(1000)[0].x<=3.41);
});

test("local spectators share live rooms, invite routing and clean shutdown",{timeout:3000},async t=>{
  const key=privateRoomCode();
  assert.deepEqual(fpsDestination(fpsInvite(key)),{room:key,spectate:false});
  assert.throws(()=>fpsDestination("#fps=bad/path"));
  const a=createFpsNetClient({map:"depot",hash:fpsInvite(key)});
  t.after(()=>a.close());
  await new Promise(resolve=>{
    const watch=createFpsNetClient({map:"depot",hash:fpsInvite(key,true),
      onSnapshot:msg=>{
        assert.equal(watch.welcome.playerId,0);
        assert.equal(msg.combatants.length,10);
        assert.equal(watch.sampleRemoteCombatants().length,10);
        assert.equal(a.sampleRemoteCombatants().length,9);
        assert.ok(a.status.rttMs>=0); resolve();
      }});
    t.after(()=>watch.close());
  });
});

test("browser automatically reconnects and resumes the same seat after transport failure",{timeout:4000},async t=>{
  const room=new FpsRoom({targetPlayers:2});
  let active, count=0, first;
  class Link {
    constructor(url) {
      assert.equal(url,"wss://play.test/v1/fps/testsite/tdm/quick");
      active=this;
      this.peer={send:bytes=>{
        const data=bytes.slice();
        queueMicrotask(()=>this.onmessage({data}));
      },close:code=>queueMicrotask(()=>this.onclose({code}))};
      room.connect(this.peer);
      queueMicrotask(()=>this.onopen());
    }
    send(data){room.receive(this.peer,data);}
    close(code){room.disconnect(this.peer,code);}
  }
  await new Promise(resolve=>{
    const client=createFpsNetClient({url:"https://play.test",WebSocketImpl:Link,onWelcome:msg=>{
      if (++count===1) {
        first=msg; active.close(1006);
      } else {
        assert.equal(msg.playerId,first.playerId);
        assert.notEqual(msg.resumeToken,first.resumeToken); resolve();
      }
    }});
    t.after(()=>client.close());
  });
});

for (const mode of Object.keys(modes)) test("complete bot exhibition and win condition / "+mode,()=>{
  const room=new FpsRoom({mode,targetPlayers:mode==="br"?50:12,map:mode==="hardpoint"?"skydeck":"depot",random:seed()});
  while (!room.ended && room.serverTick<=modes[mode].seconds*30) room.tick();
  assert.ok(room.ended);
  assert.ok(room.serverTick<=modes[mode].seconds*30);
  if (mode==="ffa") assert.equal(Math.max(...room.players.map(p=>p.kills)),25);
  else if (mode==="br") {
    assert.ok(room.players.filter(p=>p.hp>0).length<=1);
    assert.ok(room.ring.radius<room.initialRadius);
    assert.ok(room.players.some(p=>p.tier>0));
  } else {
    assert.ok(Math.max(room.alphaScore,room.bravoScore)>=modes[mode].goal || room.timeLeftSec===0);
    assert.equal(room.winner,room.alphaScore===room.bravoScore?0:room.alphaScore>room.bravoScore?1:2);
  }
});

test("BR eliminated players spectate, zone damage and near/far AOI cadence",()=>{
  const room=new FpsRoom({map:"skydeck",mode:"br",targetPlayers:24});
  const clients=Array.from({length:24},()=>socket(room));
  const [a,b,c]=clients;
  Object.assign(a.player,{x:0,z:0}); Object.assign(b.player,{x:1,z:0}); Object.assign(c.player,{x:20,z:0});
  times(12,()=>room.tick());
  const snapshots=a.packets.filter(m=>m.type===w.MSG_S2C_SNAPSHOT);
  assert.equal(snapshots.filter(m=>m.combatants.some(p=>p.id===b.player.id)).length,12);
  assert.equal(snapshots.filter(m=>m.combatants.some(p=>p.id===c.player.id)).length,3);
  room.damage(b.player,a.player,100);
  room.serverTick=30*500-1; room.tick();
  assert.equal(a.packets.at(-1).combatants.length,24);
  assert.equal(c.player.hp,90);
  times(100,()=>room.tick()); assert.equal(a.player.hp,0);
});

test("profile validates and merges partial settings, builds and monotonic progress",()=>{
  const build={name:"Stealth",primary:2,secondary:4,attachments:0x449};
  const profile=mergeProfile(null,{displayName:"River",badge:"Bento",xp:500,rank:3,kills:10,deaths:5,wins:4,
    builds:[build],settings:{fov:110,mouse:1.2,gamepad:2,touch:1.5,deadzone:.2,keybinds:{jump:"Space"},graphics:"high",audio:.6}});
  const merged=mergeProfile(profile,{kills:3,wins:7,settings:{keybinds:{fire:"Mouse0"}}});
  assert.equal(merged.kills,10); assert.equal(merged.wins,7);
  assert.deepEqual(merged.settings.keybinds,{jump:"Space",fire:"Mouse0"});
  assert.deepEqual(merged.builds,[build]); assert.equal(merged.settings.fov,110);
  for (const invalid of [{email:"secret"},{displayName:"<b>"},{xp:-1},{rank:Infinity},{wins:"10"},
    {settings:{fov:999}},{settings:{keybinds:{jump:"🚫"}}},{settings:{audio:2}},{settings:{graphics:"foo"}},
    {builds:[{...build,attachments:0x4444}]},{builds:Array(13).fill(build)},JSON.parse('{"__proto__":{}}')])
    assert.equal(mergeProfile(profile,invalid),null);
});

test("SQLite cloud sync isolates profiles, strips credentials, bounds body and rate limits",async t=>{
  const stores=new Map(), origin="https://play.test", trusted=new Set([origin]);
  let allowed=true;
  const limiter={limit:async()=>({success:allowed})};
  const env={READS:limiter,WRITES:limiter,FPS_PROFILE:{
    idFromName:key=>key,
    get(key){
      assert.match(key,/^[a-f0-9]{64}$/);
      if (!stores.has(key)) {
        const db=new DatabaseSync(":memory:"); t.after(()=>db.close());
        const sql={exec:(query,...params)=>db.prepare(query).all(...params)};
        const profile=new FpsProfile({storage:{sql}});
        stores.set(key,{fetch(req){
          assert.equal(req.headers.has("Authorization"),false);
          assert.equal(new URL(req.url).search,"");
          return profile.fetch(req);
        }});
      }
      return stores.get(key);
    }
  }};
  const fetchImpl=(url,opts)=>handleFps(new Request(url,{...opts,headers:{...opts.headers,Origin:origin}}),env,trusted);
  const url="https://site.test", account=createFpsProfileClient({url,fetchImpl,accountToken:"test-account-token-12345"});
  const device=createFpsProfileClient({url,fetchImpl,deviceKey:"f".repeat(48)});
  await account.save({xp:800,settings:{mouse:3}});
  await account.save({xp:100,settings:{audio:.3}});
  assert.equal((await account.load()).xp,800);
  assert.equal((await device.load()).xp,0);
  await assert.rejects(account.save({displayName:"a".repeat(9000)}),/422/);
  allowed=false;
  await assert.rejects(device.load(),/429/);
});

for (const n of [12,24,100]) test(n+" simultaneous binary WebSocket clients / CPU and bandwidth",t=>{
  let now=0, bytes=0, frames=0;
  const br=n===100, room=new FpsRoom({map:"skydeck",mode:br?"br":"tdm",targetPlayers:n,now:()=>now,random:seed()});
  const peers=Array.from({length:n},(_,i)=>{
    const socket={send(packet) {
      if (packet instanceof Uint8Array && packet[0]===w.MSG_S2C_SNAPSHOT) {
        bytes+=packet.byteLength; frames++;
        if (frames%211===1) assert.ok(w.decodePacket(packet));
      }
    },close(code){assert.fail("Unexpected close "+code);}};
    room.connect(socket); room.receive(socket,w.encodePacket({...hello,name:"Player"+i}));
    return socket;
  });
  const view=new DataView(new ArrayBuffer(18)), cmd={...input,buttons:8};
  let elapsed=0;
  const ticks=900;
  times(ticks+60,i=>{
    now+=1000/30; cmd.seq=i+1; cmd.clientTick=i;
    for (let j=0;j<n;j++) {
      cmd.moveX=Math.sin(i*.06+j); cmd.moveZ=Math.cos(i*.06+j);
      w.writeInput(view,cmd); room.receive(peers[j],view.buffer);
    }
    const start=performance.now(); room.tick();
    if (i>=60) elapsed+=performance.now()-start;
  });
  const avg=elapsed/ticks, rate=bytes*30/frames;
  assert.equal(frames,(ticks+60)*n);
  assert.ok(avg<(br?3:2));
  const full=(18+28*n+(br?12:0))*30;
  assert.ok(rate<=(n<=16?full:full*.6));
  t.diagnostic(n+" clients, "+avg.toFixed(4)+" ms/tick, "+Math.round(rate)+" bytes/s/client vs "+full+" full");
});

test("12 active bot tick benchmark includes movement, sight, combat, and spectator snapshots",t=>{
  const room=new FpsRoom({map:"depot",targetPlayers:12,random:seed()});
  const watcher={send(){},close(){}};
  room.connect(watcher); room.receive(watcher,w.encodePacket({...hello,spectate:true}));
  const start=performance.now(); times(1200,()=>room.tick());
  const avg=(performance.now()-start)/1200;
  assert.equal(room.serverTick,1200); assert.ok(avg<2); assert.ok(room.alphaScore+room.bravoScore>0);
  t.diagnostic("12 bots "+avg.toFixed(4)+" ms/tick");
});

for (const id of ["depot","skydeck"]) test(id+" baked assets, geometry and navigation budget",()=>{
  const dir="public/blockzero/maps/"+id+"/";
  const total=readdirSync(dir).reduce((sum,f)=>sum+statSync(dir+f).size,0);
  assert.ok(total<2500000);
  assert.deepEqual(collisionMap(JSON.parse(readFileSync(dir+"manifest.json"))),maps[id]);
  const nav=JSON.parse(readFileSync(dir+"navmesh.json"));
  assert.ok(nav.nodes.length>800 && nav.edges.length>1000);
  for(const asset of ["world","collision"]) {
    const glb=readFileSync(dir+asset+".glb");
    assert.equal(glb.toString("ascii",0,4),"glTF");
    const doc=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    assert.ok(doc.extensionsRequired.includes("EXT_meshopt_compression"));
    if (asset==="world") {
      assert.ok(doc.images.length>=3 && doc.images.every(i=>i.mimeType==="image/webp"));
      assert.ok(doc.meshes.some(m=>m.primitives.some(p=>p.attributes.COLOR_0!=null)));
    }
  }
  for (const file of ["sky","preview"]) assert.equal(readFileSync(dir+file+".webp").toString("ascii",8,12),"WEBP");
});

test("all objective routes resolve on the main walkable component, including the Test Site bus",()=>{
  for (const map of Object.keys(maps)) {
    const room=new FpsRoom({map});
    for (const path of room.nav.paths) assert.equal(path.filter(Boolean).length,room.nav.nodes.length);
    for (const p of room.players) assert.ok(room.nav.nearest(p).reachable);
  }
});

test("three-bit Gunsmith fields, secondary selection and tuned falloff align with Lane A",async()=>{
  const {weaponDamage}=await import("../worker/fps-room.js");
  assert.equal(weaponStats(5,2<<9).reloadTicks,37);
  assert.equal(weaponStats(2,3),null);
  assert.equal(weaponStats(4,1<<6),null);
  assert.equal(weaponStats(3,3<<6),null);
  assert.equal(weaponDamage(weaponStats(3),true,20),150);
  assert.equal(weaponDamage(weaponStats(0),false,90),20);
  let valid=0;
  for (let slot=0;slot<6;slot++) for (let bits=0;bits<4096;bits++) if (w.validAttachments(slot,bits)) valid++;
  assert.equal(valid,588);
  const room=new FpsRoom({map:arena,targetPlayers:2});
  const a=socket(room,{...hello,secondary:5,secondaryAttachments:8,weaponSlot:4});
  const b=socket(room);
  assert.equal(a.player.weapon,4); assert.equal(a.player.sidearm.id,"vectors");
  assert.ok(a.player.sidearm.suppressed);
  assert.equal(a.player.pistol,24);
  assert.equal(room.shoot(a.player,{...ray,weaponSlot:4,oz:-8}),true);
  assert.equal(a.player.pistol,23);
  assert.equal(a.player.radar,0);
  assert.ok(b.player.hp<100);
});

test("client predicts a hit before confirmation, reports skipped ticks and ignores stale snapshots",async t=>{
  const room=new FpsRoom({map:arena,targetPlayers:2});
  const phases=[];
  let peer;
  class Link {
    constructor() {
      peer={send:bytes=>{
        const data=bytes.slice();
        queueMicrotask(()=>this.onmessage({data}));
      },close:()=>{}};
      room.connect(peer);
      queueMicrotask(()=>this.onopen());
    }
    send(data){ room.receive(peer,data); }
    close(){room.disconnect(peer);}
  }
  const client=createFpsNetClient({url:"https://play.test",map:"depot",WebSocketImpl:Link,
    onPredictedHit:hit=>phases.push(["prediction",hit.seq]),
    onEvent:msg=>{ if (msg.event===w.EVENTS.HEADSHOT) phases.push(["confirmed",msg.seq]); }});
  t.after(()=>client.close());
  await new Promise(resolve=>setImmediate(resolve));
  const b=socket(room), a=room.clients.get(peer).player;
  Object.assign(a,{x:0,y:0,z:0}); Object.assign(b.player,{x:0,y:0,z:2});
  room.tick();
  await new Promise(resolve=>setImmediate(resolve));
  client.updateCommand({yaw:Math.PI/2,pitch:0,moveX:0,moveZ:1,buttons:2,slot:1});
  assert.equal(a.input.moveX,-1); assert.equal(a.weapon,4);
  client.updateCommand({yaw:Math.PI,pitch:0,moveX:0,moveZ:0,buttons:1,slot:0});
  const seq=client.shoot({...ray,renderTick:room.serverTick});
  assert.deepEqual(phases,[["prediction",seq]]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(phases[1],["confirmed",seq]);
  room.serverTick+=2; room.snapshots(); room.snapshots();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(client.status.dropped,1);
  assert.equal(client.status.received,2);
});

test("100 active combatants with bot targeting and rewind stay under the large-room CPU budget",t=>{
  const room=new FpsRoom({map:"testsite",mode:"br",targetPlayers:100,random:seed()});
  const start=performance.now();
  times(90,()=>room.tick());
  const avg=(performance.now()-start)/90;
  assert.equal(room.players.length,100); assert.ok(avg<3);
  t.diagnostic("100 BR bots "+avg.toFixed(4)+" ms/tick");
});

test("intentional leave releases immediately and domination sends all three owners",()=>{
  const room=new FpsRoom({mode:"domination",map:arena,targetPlayers:2});
  const a=socket(room), b=socket(room);
  a.player.x=-5; b.player.x=5; a.player.z=b.player.z=0;
  room.tick();
  const zones=a.packets.filter(m=>m.event===w.EVENTS.ZONES).at(-1);
  assert.equal(zones.value,1<<2|2<<4);
  room.disconnect(a,1000,"",true);
  assert.equal(room.players.filter(p=>p.isBot).length,1);
  assert.equal(room.sessions.has(a.welcome.resumeToken),false);
});
