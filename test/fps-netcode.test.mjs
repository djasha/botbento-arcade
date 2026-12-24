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
function socket(room,packet=hello,options) {
  const s={packets:[],send(bytes){ this.packets.push(w.decodePacket(bytes)); },close(code){ this.code=code; }};
  room.connect(s,options);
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
    const data=w.encodePacket({type:w.MSG_S2C_EVENT,event,actor:10,target:event===w.EVENTS.PROJECTILE?3:11,value:21,seq:17,x:1,y:2,z:3,roster});
    const decoded=w.decodePacket(data);
    assert.equal(decoded.event,event);
    if (event===w.EVENTS.ROSTER_UPDATE) assert.deepEqual(decoded.roster,roster);
    else assert.equal(data.byteLength,event===w.EVENTS.PROJECTILE?34:[w.EVENTS.SMOKE_DEPLOY,w.EVENTS.ABILITY_EVENT].includes(event)?30:[w.EVENTS.FRAG_EXPLODE,w.EVENTS.FLASH_DETONATE].includes(event)?22:10);
  }
  for (const n of [2,12,24,100]) {
    const combatants=Array.from({length:n},(_,i)=>({id:i+1,team:0,flags:7,weapon:2,hp:90,
      x:2,y:1,z:0,yaw:-1,pitch:.5,kills:99,deaths:3,streak:5,tier:2,operatorId:i%5,ammo:8}));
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
    {...hello,attachments:0x3000},{...hello,primary:19},{...input,weaponSlot:5},{...input,pitch:2},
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
  assert.equal(weaponStats(19,1),null);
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
  else if (mode==="br" || mode==="resurgence") {
    const alive=room.players.filter(p=>p.hp>0);
    assert.ok(alive.length>=1 && alive.length<=room.squadSize);
    assert.ok(alive.every(p=>p.team===room.winner));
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

test("cloud graphics settings validate partial updates and migrate previous profiles",()=>{
  const old = mergeProfile({settings:{graphics:"high",audio:.8}},{});
  assert.equal(old.settings.aa,"auto");
  assert.equal(old.settings.sharpness,.3);
  assert.equal(old.settings.scale,1);
  for (const aa of ["auto","off","msaa","smaa"]) {
    const saved = mergeProfile(old,{settings:{aa,sharpness:.35,scale:.75}});
    assert.deepEqual(saved.settings,{...old.settings,aa,sharpness:.35,scale:.75});
  }
  for (const settings of [{aa:"fxaa"},{aa:4},{scale:.49},{scale:1.1},{sharpness:-.01},{sharpness:1.01},{sharpness:"0.3"}])
    assert.equal(mergeProfile(old,{settings}),null);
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
  await account.save({xp:800,settings:{mouse:3},operatorId:4,skins:{9:"carbon"},achievements:["arrival"]});
  await account.save({xp:100,settings:{audio:.3}});
  const profile=await account.load();
  assert.equal(profile.xp,800);
  assert.deepEqual(profile.skins,{9:"carbon"});
  assert.deepEqual(profile.achievements,["arrival"]);
  assert.equal(profile.operatorId,4);
  assert.deepEqual((await device.load()).skins,{});
  assert.equal((await device.load()).xp,0);
  await assert.rejects(account.save({displayName:"a".repeat(9000)}),/422/);
  // My Arcade reads one account's unlocked IDs, never the profile or a write.
  const shelf=(headers,method="GET")=>fetchImpl(url+"/v1/fps/achievements",{headers,method});
  assert.equal((await shelf({},"OPTIONS")).status,204);
  assert.equal((await shelf({})).status,401);
  assert.equal((await shelf(device.authorize(),"PATCH")).status,405);
  assert.equal((await handleFps(new Request(url+"/v1/fps/achievements",
    {headers:{...device.authorize(),Origin:"https://other.test"}}),env,trusted)).status,403);
  assert.deepEqual(await (await shelf(device.authorize())).json(),{achievements:[]});
  await device.save({xp:900,settings:{mouse:3},achievements:["arrival","rifle"]});
  const response=await shelf(device.authorize());
  assert.equal(response.headers.get("Access-Control-Allow-Origin"),origin);
  assert.match(response.headers.get("Cache-Control"),/no-store/);
  assert.deepEqual(await response.json(),{achievements:["arrival","rifle"]});
  assert.deepEqual(await (await shelf({Authorization:"Device "+"a".repeat(48)})).json(),{achievements:[]});
  assert.equal((await device.load()).xp,900);
  const future={...env,FPS_PROFILE:{idFromName:key=>key,get:()=>({fetch:()=>Response.json({
    achievements:["arrival","other","arrival",{name:"private"}],settings:{},displayName:"private"
  })})}};
  const narrow=await handleFps(new Request(url+"/v1/fps/achievements",
    {headers:{Origin:origin,...device.authorize()}}),future,trusted);
  assert.deepEqual(await narrow.json(),{achievements:["arrival"]});
  allowed=false;
  await assert.rejects(device.load(),/429/);
  assert.equal((await shelf(device.authorize())).status,429);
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
  assert.equal(weaponStats(5,2<<9).reloadTicks,35);
  assert.equal(weaponStats(2,3),null);
  assert.equal(weaponStats(4,1<<6),null);
  assert.equal(weaponStats(3,3<<6),null);
  assert.equal(weaponDamage(weaponStats(3),true,20),220);
  assert.equal(weaponDamage(weaponStats(0),false,90),20);
  let valid=0;
  for (let slot=0;slot<6;slot++) for (let bits=0;bits<4096;bits++) if (w.validAttachments(slot,bits)) valid++;
  assert.equal(valid,924);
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
  // The welcome selects Test Site. Its bus blocks this ray at x=0.
  assert.equal(client.collisionMap.id,"testsite");
  Object.assign(a,{x:7,y:0,z:0}); Object.assign(b.player,{x:7,y:0,z:2});
  room.tick();
  await new Promise(resolve=>setImmediate(resolve));
  client.updateCommand({yaw:Math.PI/2,pitch:0,moveX:0,moveZ:1,buttons:2,slot:1});
  assert.equal(a.input.moveX,-1); assert.equal(a.weapon,4);
  client.updateCommand({yaw:Math.PI,pitch:0,moveX:0,moveZ:0,buttons:1,slot:0});
  const seq=client.shoot({...ray,ox:7,renderTick:room.serverTick});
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

const packets=(client,type)=>client.packets.filter(p=>p?.type===type);
const send=(room,client,packet)=>room.receive(client,w.encodePacket(packet));
test("team chat trusts server identity and all-view grants, ALL reaches every seat, limit survives resume",()=>{
  let now=100;
  const room=new FpsRoom({map:arena,targetPlayers:4,now:()=>now});
  const a=socket(room,{...hello,team:1,name:"<Chef>"}), ally=socket(room,{...hello,team:1});
  const enemy=socket(room,{...hello,team:2}), watch=socket(room,{...hello,spectate:true,allView:true});
  const referee=socket(room,{...hello,spectate:true},{allView:true});
  const chat=(client,channel,text)=>send(room,client,{type:w.MSG_C2S_CHAT,channel,text,
    senderId:99,senderName:"Imposter",senderTeam:2,ts:0});
  const messages=client=>packets(client,w.MSG_S2C_CHAT);
  chat(a,1,"  \x00\n\x7f\u0085  ");
  chat(a,1,"<img>\x00\n\x7f\u0085\u202eGo 🍱");
  assert.deepEqual(messages(ally),[{type:w.MSG_S2C_CHAT,senderId:a.player.id,senderTeam:1,
    senderName:"Chef",channel:1,text:"imgGo 🍱",ts:100}]);
  assert.deepEqual(messages(referee),messages(ally));
  for (const q of [enemy,watch]) assert.equal(messages(q).length,0);
  chat(a,0,"🍱".repeat(190));
  for (const q of [a,ally,enemy,watch,referee]) assert.equal(messages(q).at(-1).text,"🍱".repeat(180));
  chat(a,0,"three"); chat(a,1,"four"); chat(a,0,"blocked");
  chat(watch,0,"impersonate");
  assert.equal(messages(ally).length,4);
  room.disconnect(a);
  const back=socket(room,{type:w.MSG_C2S_RESUME,resumeToken:a.welcome.resumeToken});
  now+=4999; chat(back,0,"still blocked");
  assert.equal(messages(ally).length,4);
  now++; chat(back,0,"allowed");
  assert.deepEqual(messages(enemy).map(m=>m.text),["🍱".repeat(180),"three","allowed"]);
  chat(ally,1,"independent");
  assert.equal(messages(back).at(-1).text,"independent");
});

test("solo team zero never grants a shared chat or voice channel",()=>{
  const {room,a,b}=duel({mode:"ffa"});
  send(room,a,{type:w.MSG_C2S_CHAT,channel:1,text:"private"});
  for (const client of [a,b]) send(room,client,{type:w.MSG_C2S_VOICE_STATE,channel:0,enabled:1,speaking:1});
  assert.equal(packets(b,w.MSG_S2C_CHAT).length,0);
  assert.equal(room.clients.get(b).links.size,0);
});

test("voice state, team offers, open listeners, mute, channel changes and disconnect revoke routing",()=>{
  const room=new FpsRoom({map:arena,targetPlayers:4});
  const a=socket(room,{...hello,team:1}), ally=socket(room,{...hello,team:1});
  const enemy=socket(room,{...hello,team:2}), off=socket(room,{...hello,team:2});
  const watch=socket(room,{...hello,spectate:true}), other=socket(room,{...hello,spectate:true});
  const id=q=>room.clients.get(q).voiceId;
  const state=(q,channel,speaking=0,enabled=1)=>send(room,q,{type:w.MSG_C2S_VOICE_STATE,enabled,channel,speaking});
  const last=(q,sender)=>packets(q,w.MSG_S2C_VOICE_STATE).findLast(m=>m.senderId===sender);
  const signal=(from,to,kind="offer",direction="sendrecv",version)=>send(room,from,{
    type:w.MSG_C2S_VOICE_SIGNAL,kind,targetId:id(to),version,senderId:99,
    payload:kind==="ice"?{candidate:"candidate:1",sdpMid:"0"}:
      {type:kind,sdp:"v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na="+direction+"\r\n"}});
  const signals=q=>packets(q,w.MSG_S2C_VOICE_SIGNAL);
  for (const q of [a,ally,enemy,watch,other]) state(q,0);
  assert.notEqual(id(watch),id(other));
  state(a,0,1);
  assert.equal(last(ally,id(a)).speaking,1);
  assert.equal(last(enemy,id(a)),undefined);
  for (const q of [ally,enemy,watch,off,a]) signal(a,q);
  assert.equal(signals(ally)[0].senderId,id(a));
  for (const q of [enemy,watch,off,a]) assert.equal(signals(q).length,0);
  signal(ally,a,"answer"); signal(ally,a,"ice");
  assert.deepEqual(signals(a).map(m=>m.kind),["answer","ice"]);
  state(a,1,1);
  const open=last(enemy,id(a));
  assert.deepEqual([open.speaking,open.canSend,open.canReceive],[1,0,1]);
  state(watch,1,1);
  assert.equal(last(watch,id(watch)).speaking,0);
  for (const q of [enemy,watch,off]) signal(a,q,"offer","sendonly");
  assert.equal(signals(off).length,0);
  for (const q of [enemy,watch]) {
    assert.equal(signals(q).length,1);
    signal(q,a); signal(q,a,"answer","sendrecv");
    signal(q,a,"answer","recvonly"); signal(q,a,"ice");
  }
  assert.equal(signals(a).length,6);
  state(enemy,1);
  signal(a,enemy,"ice",null,open.version);
  assert.equal(signals(enemy).length,1,"old ICE discarded after scope change");
  signal(enemy,a);
  assert.equal(signals(a).length,7);
  const mute=muted=>send(room,enemy,{type:w.MSG_C2S_VOICE_MUTE,targetId:id(a),muted});
  mute(1);
  assert.equal(last(a,id(enemy)).enabled,0);
  signal(enemy,a); signal(a,enemy); signal(a,enemy,"ice");
  assert.equal(signals(a).length,7); assert.equal(signals(enemy).length,1);
  mute(0); signal(a,enemy);
  assert.equal(signals(enemy).length,2);
  state(a,0); signal(a,enemy);
  assert.equal(signals(enemy).length,2);
  state(enemy,0); signal(a,enemy,"ice");
  assert.equal(signals(enemy).length,2);
  const former=id(a);
  room.disconnect(a);
  assert.equal(last(ally,former).enabled,0);
  assert.equal(room.clients.get(ally).links.has(former),false);
  assert.equal(room.peer(former),undefined);
});

test("chat/voice reject malformed fields, invalid UTF-8 and invalid type frames",()=>{
  for (const packet of [
    {type:w.MSG_C2S_CHAT,channel:2,text:"oops"},
    {type:w.MSG_C2S_CHAT,channel:1,text:{}},
    {type:w.MSG_C2S_VOICE_STATE,channel:1,enabled:0,speaking:1},
    {type:w.MSG_C2S_VOICE_STATE,channel:2,enabled:1,speaking:0},
    {type:w.MSG_C2S_VOICE_SIGNAL,targetId:0,kind:"ice",payload:{candidate:"x"}},
    {type:w.MSG_C2S_VOICE_SIGNAL,targetId:2,kind:"offer",payload:{type:"answer",sdp:"x"}},
    {type:w.MSG_C2S_VOICE_SIGNAL,targetId:2,kind:"ice",payload:{candidate:1}},
    {type:w.MSG_C2S_VOICE_MUTE,targetId:1000,muted:1}
  ]) assert.equal(w.decodePacket(w.encodePacket(packet)),null);
  assert.equal(w.decodePacket(new Uint8Array([w.MSG_C2S_CHAT,255])),null);
  assert.throws(()=>w.encodePacket({type:w.MSG_C2S_CHAT,channel:0,text:"x".repeat(4096)}),RangeError);
  const {room,a}=duel();
  send(room,a,{type:w.MSG_S2C_CHAT,channel:0,senderId:1,senderTeam:1,senderName:"forged",ts:2,text:"x"});
  assert.equal(a.code,4000);
});

test("net chat subscriptions and typing guard work through the live local bridge",async t=>{
  const room=privateRoomCode(), got=[], events=[];
  const a=createFpsNetClient({room,team:1,primary:6,secondary:8});
  const b=createFpsNetClient({room,team:1,onChat:m=>got.push(m)});
  t.after(()=>{a.close();b.close();});
  const stop=b.subscribeComms({onChat:m=>events.push(m)});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  await flush();
  assert.equal(a.sendChat("  "),false);
  assert.equal(a.sendChat("hi",1),true);
  a.setTyping(true); a.updateInput({moveX:1,buttons:1});
  assert.equal(a.shoot(ray),0);
  a.setTyping(false); assert.ok(a.shoot(ray)>0);
  await flush();
  assert.deepEqual(events,got); assert.equal(got[0].text,"hi");
  stop(); a.sendChat("again"); await flush();
  assert.equal(events.length,1); assert.equal(got.length,2);
});

test("nine Gunsmith IDs and authoritative one-taps, Longbow chest, Scout speed and sidearm slot",()=>{
  const ids=["bx14","koi9","breach12","longbow","m9","vectors","sunbird","scout","magnum"];
  for (const [id,name] of ids.entries()) {
    const side=[4,5,8].includes(id), primary=side?0:id, secondary=side?id:4, weaponSlot=side?4:id;
    assert.ok(w.validBuild(primary,secondary,0,0));
    assert.equal(weaponStats(id).id,name);
    const room=new FpsRoom({map:arena,targetPlayers:2});
    const a=socket(room,{...hello,primary,secondary,weaponSlot}), b=socket(room);
    Object.assign(a.player,{x:0,y:0,z:0}); Object.assign(b.player,{x:0,y:0,z:10});
    room.tick();
    assert.equal(packets(a,w.MSG_S2C_SNAPSHOT).at(-1).combatants.find(p=>p.id===a.player.id).weapon,weaponSlot);
    send(room,a,{...input,weaponSlot,buttons:1,moveX:0,moveZ:0});
    send(room,a,{...ray,weaponSlot,renderTick:1,dy:id===3?-.045:0,dz:id===3?Math.sqrt(1-.045**2):1});
    assert.ok(b.player.hp<100);
    if (id===3 || id>=6) assert.equal(b.player.hp,id===6?15:0);
    if (id===3) assert.ok(a.packets.some(p=>p.event===w.EVENTS.HIT_CONFIRM));
    if (id>=6) assert.ok(a.packets.some(p=>p.event===w.EVENTS.HEADSHOT));
  }
  for (const [id,rpm,damage,head,mag] of [[6,545,34,85,30],[7,88,90,190,8],[8,220,54,135,7]]) {
    const s=weaponStats(id);
    assert.deepEqual([s.rpm,s.damage,s.head,s.mag],[rpm,damage,head,mag]);
  }
  assert.ok(weaponStats(6).recoilPitch>weaponStats(0).recoilPitch);
  assert.ok(weaponStats(7).ads<weaponStats(3).ads);
  const step=weaponSlot=>movePlayer({x:0,y:0,z:0},{weaponSlot,buttons:w.BUTTONS.ads,moveX:1},arena).x;
  assert.ok(step(7)>step(3));
  assert.equal(w.validBuild(8,4,0),false);
  assert.equal(w.validBuild(0,7,0),false);
  assert.equal(w.validAttachments(7,3<<6),false);
  assert.equal(w.validAttachments(8,1<<6),false);
  assert.ok(mergeProfile(null,{builds:[{primary:7,secondary:8,attachments:0}]}));
});

test("flash and smoke use the existing throw edge, carry world coordinates, do no damage and expire",()=>{
  const {room,a,b}=duel();
  const toss=(seq,utility)=>send(room,a,{...input,seq,utility,buttons:w.BUTTONS.frag,moveX:0,moveZ:0,yaw:Math.PI});
  toss(1,w.UTILITY.flash); room.tick();
  send(room,a,{...input,seq:2,buttons:0,moveX:0,moveZ:0});
  toss(3,w.UTILITY.smoke);
  times(78,()=>room.tick());
  for (const client of [a,b]) {
    for (const event of [w.EVENTS.FLASH_DETONATE,w.EVENTS.SMOKE_DEPLOY]) {
      const msg=client.packets.find(p=>p.event===event);
      assert.equal(msg.actor,a.player.id);
      assert.ok(Math.abs(msg.x)<.001 && msg.y===.5 && Math.abs(msg.z-9.8)<.001);
      if (event===w.EVENTS.SMOKE_DEPLOY) {
        assert.ok(Math.abs(msg.radius-5.2)<.001); assert.equal(msg.duration,14);
      }
    }
    assert.equal(client.player.hp,100);
  }
  assert.equal(a.player.grenade,0);
  times(30,()=>room.tick());
  const watch=socket(room,{...hello,spectate:true});
  assert.equal(watch.packets.at(-1).duration,13);
  times(390,()=>room.tick());
  assert.equal(room.smokes.length,0);
  assert.equal(w.decodePacket(w.encodePacket({...input,utility:3})),null);
});

test("smoke immediately breaks bot tracking and fire, bullets pass through, sight returns at 14 s",()=>{
  const room=new FpsRoom({map:arena,targetPlayers:2,random:seed()});
  const a=socket(room), bot=room.players.find(p=>p.isBot);
  Object.assign(a.player,{x:0,y:0,z:0,yaw:Math.PI,utility:w.UTILITY.smoke,pendingButtons:w.BUTTONS.frag});
  Object.assign(bot,{x:0,y:0,z:18});
  room.think(bot); assert.equal(bot.target,a.player);
  room.actions(a.player); room.serverTick=78; room.grenades();
  const rounds=bot.mag;
  room.think(bot);
  assert.equal(bot.target,undefined); assert.equal(bot.mag,rounds);
  room.tick();
  assert.ok(room.shoot(a.player,{...ray,renderTick:room.serverTick}));
  assert.ok(bot.hp<100);
  room.serverTick=78+14*w.TICK_RATE-1; room.grenades(); room.think(bot);
  assert.equal(bot.target,undefined);
  room.serverTick++; room.grenades(); room.think(bot);
  assert.equal(bot.target,a.player);
});

test("frag splash cannot cross a low wall between the blast and a target",()=>{
  const {room,a,b}=duel({map:{...arena,boxes:[[-2,0,8,2,1.2,8.3]]}});
  room.frags.push({owner:a.player,x:0,y:.5,z:7,tick:room.serverTick});
  room.grenades();
  assert.equal(b.player.hp,100);
  assert.ok(b.packets.some(m=>m.event===w.EVENTS.FRAG_EXPLODE));
});

const activate=(room,client)=>send(room,client,{type:w.MSG_C2S_ABILITY});
const casts=client=>client.packets.filter(msg=>msg.event===w.EVENTS.ABILITY_EVENT);
function operators(operatorId,options={}) {
  const room=new FpsRoom({map:arena,targetPlayers:2,...options});
  const a=socket(room,{...hello,team:1,operatorId}), b=socket(room,{...hello,team:2});
  Object.assign(a.player,{x:0,y:0,z:0,yaw:Math.PI});
  Object.assign(b.player,{x:0,y:0,z:10});
  room.tick();
  return {room,a,b};
}

test("operator byte is optional on old joins, validated on loadout and packed beside loot tier",()=>{
  assert.equal(w.decodePacket(w.encodePacket(hello)).operatorId,0);
  assert.equal(w.decodePacket(w.encodePacket({...hello,operatorId:20})),null);
  assert.equal(w.decodePacket(w.encodePacket({...hello,type:w.MSG_C2S_LOADOUT,operatorId:255})),null);
  assert.equal(w.decodePacket(new Uint8Array([w.MSG_C2S_ABILITY,1])),null);
  const {room,a,b}=operators(3);
  const self=()=>packets(a,w.MSG_S2C_SNAPSHOT).at(-1).combatants.find(p=>p.id===a.player.id);
  assert.equal(self().operatorId,3);
  const change={type:w.MSG_C2S_LOADOUT,primary:7,secondary:8,secondaryAttachments:8,operatorId:4};
  room.damage(b.player,a.player,1);
  send(room,a,change); assert.equal(a.player.operatorId,3);
  room.damage(b.player,a.player,100);
  activate(room,a); assert.equal(casts(a).length,0);
  send(room,a,change); assert.equal(a.player.operatorId,4);
  assert.equal(b.packets.at(-1).operatorId,4);
  a.player.tier=3; room.snapshots();
  assert.equal(self().operatorId,4); assert.equal(self().tier,3);
  const watcher=socket(room,{...hello,spectate:true});
  activate(room,watcher); assert.equal(casts(watcher).length,0);
});

test("regen waits 4.5 seconds from the latest damage, heals 25 per second and caps at 100",()=>{
  const {room,a,b}=duel(), p=a.player;
  room.damage(b.player,p,60);
  times(134,()=>room.tick());
  assert.equal(p.hp,40);
  room.damage(b.player,p,5);
  times(135,()=>room.tick());
  assert.equal(p.hp,35);
  times(30,()=>room.tick());
  assert.equal(p.hp,60);
  assert.equal(packets(a,w.MSG_S2C_SNAPSHOT).at(-1).combatants.find(q=>q.id===p.id).hp,60);
  times(60,()=>room.tick());
  assert.equal(p.hp,100);
});

test("all twenty operator kits enforce server cooldowns, Vex heals and boosts speed for 3 seconds",()=>{
  for (const [id,seconds] of [18,20,22,12,20,12,18,20,20,12,18,20,22,20,20,12,22,18,18,20].entries()) {
    const {room,a,b}=operators(id), p=a.player, start=room.serverTick;
    room.damage(b.player,p,60);
    activate(room,a); activate(room,a);
    assert.equal(p.abilityReady,start+seconds*w.TICK_RATE);
    assert.equal(casts(a).length,1);
    assert.equal(casts(a)[0].operatorId,id);
    assert.equal(casts(a)[0].cooldown,seconds);
    if (id===0) {
      assert.equal(p.hp,85);
      send(room,a,{...input,moveZ:0,buttons:0}); room.tick();
      assert.ok(Math.abs(p.x-5.6*1.2/30)<.0001);
      assert.ok(packets(a,w.MSG_S2C_SNAPSHOT).at(-1).combatants.find(q=>q.id===p.id).flags&w.FLAGS.stim);
      times(89,()=>room.tick());
      const x=p.x;
      send(room,a,{...input,seq:2,moveZ:0,buttons:0}); room.tick();
      assert.ok(Math.abs(p.x-x-5.6/30)<.0001);
      room.serverTick=p.abilityReady-1; activate(room,a);
      assert.equal(casts(a).length,1);
      room.tick(); activate(room,a);
      assert.equal(casts(a).length,2);
      assert.equal(p.hp,100);
    }
  }
});

test("Kira scans only nearby enemies for nearby teammates and clears radar flags after 4 seconds",()=>{
  const {room,a,b}=operators(1);
  const near=socket(room,{...hello,team:1}), far=socket(room,{...hello,team:1}), spectator=socket(room,{...hello,spectate:true});
  Object.assign(a.player,{x:-16,z:0}); Object.assign(near.player,{x:-10,z:0});
  Object.assign(far.player,{x:16,z:0}); Object.assign(b.player,{x:10,z:0});
  activate(room,a); room.snapshots();
  const marked=client=>!!(packets(client,w.MSG_S2C_SNAPSHOT).at(-1).combatants.find(q=>q.id===b.player.id).flags&w.FLAGS.uav);
  for (const q of [a,near]) {
    assert.equal(casts(q).length,1); assert.ok(marked(q));
  }
  for (const q of [b,far,spectator]) {
    assert.equal(casts(q).length,0); assert.equal(marked(q),false);
  }
  b.player.x=16; room.snapshots(); assert.equal(marked(near),false);
  b.player.x=10; times(120,()=>room.tick()); assert.equal(marked(near),false);
});

test("Brig cover blocks shots in this room only and late joiners see remaining lifetime",()=>{
  const {room,a,b}=operators(2);
  const other=new FpsRoom({map:arena,targetPlayers:2});
  activate(room,a);
  assert.equal(room.covers.length,1);
  assert.equal(other.map.boxes.length,0); assert.equal(arena.boxes.length,0);
  assert.equal(room.shoot(a.player,{...ray,renderTick:room.serverTick}),true);
  assert.equal(b.player.hp,100);
  times(30,()=>room.tick());
  const watch=socket(room,{...hello,spectate:true});
  assert.equal(casts(watch)[0].duration,11);
  times(330,()=>room.tick());
  assert.equal(room.covers.length,0);
  assert.ok(room.shoot(a.player,{...ray,renderTick:room.serverTick}));
  assert.ok(b.player.hp<100);
});

test("Nova travels 6.5 m along movement or stops before thin cover on a look-directed dash",()=>{
  const {room,a}=operators(3);
  send(room,a,{...input,moveZ:0,buttons:0}); activate(room,a);
  assert.equal(a.player.x,6.5); assert.equal(casts(a)[0].x,6.5);
  const blocked=operators(3,{map:{...arena,boxes:[[-2,0,3,2,3,3.01]]}});
  activate(blocked.room,blocked.a);
  assert.ok(blocked.a.player.z>2.5 && blocked.a.player.z<=2.68);
});

test("Ash charge produces a primary blast and four delayed shards without consuming utility",()=>{
  const {room,a,b}=operators(4);
  b.player.z=18;
  activate(room,a);
  assert.equal(a.player.grenade,2);
  const blasts=()=>a.packets.filter(p=>p.event===w.EVENTS.FRAG_EXPLODE);
  times(78,()=>room.tick()); assert.equal(blasts().length,1);
  b.player.z=14;
  times(12,()=>room.tick()); assert.equal(blasts().length,5);
  assert.ok(b.player.hp<100 && b.player.hp>0);
});

test("client receives its ability event and suppresses ability input during chat",async t=>{
  const events=[];
  const net=createFpsNetClient({room:privateRoomCode(),operatorId:0,onEvent:e=>events.push(e)});
  t.after(()=>net.close());
  await new Promise(resolve=>setImmediate(resolve));
  net.setTyping(true); assert.equal(net.useAbility(),false);
  net.setTyping(false); assert.ok(net.useAbility());
  await new Promise(resolve=>setImmediate(resolve));
  const event=events.find(e=>e.event===w.EVENTS.ABILITY_EVENT);
  assert.equal(net.abilityReadyTick,event.seq+18*30);
});

test("voice controller requests permission only on opt-in and stops a late mic after disconnect",async t=>{
  const {createVoiceController}=await import("../src/games/blockzero/comms.js");
  let request,requests=0,stopped=0,listener;
  const mediaDevices={getUserMedia(options){
    requests++;
    assert.deepEqual(options,{audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    return new Promise((resolve,reject)=>{ request={resolve,reject}; });
  }};
  for (const [key,value] of Object.entries({navigator:{mediaDevices},RTCPeerConnection:class {}})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{ if (old) Object.defineProperty(globalThis,key,old); else delete globalThis[key]; });
  }
  const net={welcome:{playerId:1},status:{state:"connected"},setVoiceState:()=>true,
    subscribeComms(fn){ listener=fn; return ()=>{listener=null;}; }};
  const voice=createVoiceController({net});
  assert.equal(requests,0);
  const denied=voice.enableVoice();
  request.reject(new Error("denied")); assert.equal(await denied,false);
  assert.match(voice.state.error,/Mic unavailable/);
  const interrupted=voice.enableVoice();
  listener.onStatus({state:"reconnecting"});
  request.resolve({getTracks:()=>[{stop:()=>stopped++}]});
  assert.equal(await interrupted,false); assert.equal(stopped,1);
  assert.equal(voice.state.enabled,false);
  net.welcome.playerId=0;
  assert.equal(await voice.enableVoice(),true);
  assert.equal(requests,2,"spectator never requests mic");
  voice.destroy(); assert.equal(listener,null);
});

test("listener mute closes the peer immediately, unmute negotiates a new version, disconnect closes it",async t=>{
  const {createVoiceController}=await import("../src/games/blockzero/comms.js");
  let listener,created=0,closed=0;
  const prior=Object.getOwnPropertyDescriptor(globalThis,"RTCPeerConnection");
  class Peer { constructor(){created++;} close(){closed++;} }
  Object.defineProperty(globalThis,"RTCPeerConnection",{configurable:true,value:Peer});
  t.after(()=>{
    if (prior) Object.defineProperty(globalThis,"RTCPeerConnection",prior);
    else delete globalThis.RTCPeerConnection;
  });
  const calls=[];
  const net={welcome:{playerId:0},status:{state:"connected"},setVoiceState:()=>true,
    muteVoice:(id,muted)=>calls.push([id,muted]),subscribeComms(fn){listener=fn;return ()=>{};}};
  const voice=createVoiceController({net});
  await voice.enableVoice();
  const state={senderId:4,senderTeam:2,enabled:1,speaking:1,canReceive:1,canSend:0,version:1};
  listener.onVoiceState(state); assert.equal(created,1); assert.ok(voice.isSpeaking(4));
  voice.toggleMute(4); assert.equal(closed,1); assert.equal(voice.isSpeaking(4),false);
  listener.onVoiceState(state); assert.equal(created,1);
  voice.toggleMute(4); listener.onVoiceState({...state,version:2}); assert.equal(created,2);
  assert.deepEqual(calls,[[4,true],[4,false]]);
  listener.onStatus({state:"closed"}); assert.equal(closed,2);
  voice.destroy(); assert.equal(closed,2);
});

test("all 15 guns round-trip through Gunsmith, inputs, shots and authoritative snapshots",async()=>{
  const {weaponDamage}=await import("../worker/fps-room.js");
  const ids=["bx14","koi9","breach12","longbow","m9","vectors","sunbird","scout","magnum",
    "tern","osprey","wasp","nightjar","gale12","heron"];
  for (const [id,name] of ids.entries()) {
    const side=[4,5,8].includes(id), primary=side?0:id, secondary=side?id:4, weaponSlot=side?4:id;
    const stats=weaponStats(id);
    assert.equal(stats.id,name);
    assert.equal(w.decodePacket(w.encodePacket({type:w.MSG_C2S_LOADOUT,primary,secondary})).primary,primary);
    const {HEAD,TORSO,LIMB}=w.HIT_ZONE;
    assert.ok(stats.head>stats.damage && stats.damage>stats.limb);
    for (const zone of [HEAD,TORSO,LIMB]) {
      const close=weaponDamage(stats,zone,0), far=weaponDamage(stats,zone,180);
      assert.ok(close>far && far>0);
      assert.equal(weaponDamage(stats,zone,stats.falloff[0]),close);
      assert.equal(weaponDamage(stats,zone,stats.falloff[1]),far);
    }
    const room=new FpsRoom({map:arena,targetPlayers:2,random:seed()});
    const a=socket(room,{...hello,primary,secondary,weaponSlot}), b=socket(room);
    Object.assign(a.player,{x:0,y:0,z:0}); Object.assign(b.player,{x:0,y:0,z:10});
    room.tick();
    send(room,a,{...input,weaponSlot,buttons:1,moveX:0,moveZ:0});
    send(room,a,{...ray,weaponSlot,renderTick:1});
    room.tick();
    const self=packets(a,w.MSG_S2C_SNAPSHOT).at(-1).combatants.find(p=>p.id===a.player.id);
    assert.equal(self.weapon,weaponSlot);
    assert.equal(self.ammo,stats.mag-1);
    assert.ok(b.player.hp<100);
  }
  assert.equal(weaponStats(12).suppressed,true);
  for (const [id,bits] of [[12,8],[12,16],[13,2],[14,3<<6],[15,1],[16,8],[16,1<<9],[17,3<<6],[19,0]])
    assert.equal(weaponStats(id,bits),null);
  assert.equal(w.validBuild(1.5,4,0),false);
  assert.equal(w.validBuild(9,14,0),false);
});

test("all Gunsmith zone values and falloff match the room, including suppressors",async()=>{
  const {weaponDamage}=await import("../worker/fps-room.js");
  const {GUNS,wireId,tune,damageAt}=await import("../src/games/blockzero/weapons.js");
  const expected=[[60,28,17],[48,22,14],[40,20,12],[220,105,62],[70,32,20],[42,19,12],[85,34,20],
    [190,90,54],[135,54,32],[68,31,19],[95,45,27],[64,30,18],[58,26,16],[30,14,9],[112,52,32],[145,145,145],[132,58,36],[62,30,19]];
  assert.equal(GUNS.length,expected.length);
  for (const [n,id] of GUNS.entries()) for (const bits of [0,8]) {
    const stats=weaponStats(wireId(id),bits);
    if (!stats) { assert.equal(bits,8); continue; }
    const gun=tune(id,bits?{muzzle:"suppressor"}:{});
    assert.deepEqual([gun.head,gun.damage,gun.lower],expected[n],id);
    assert.deepEqual(stats.falloff,gun.falloff);
    for (const [zone,key] of [[1,"head"],[2,"upper"],[4,"lower"]]) for (const distance of [0,11,23,42,60,89,150,201])
      assert.equal(weaponDamage(stats,zone,distance),damageAt(gun,key,distance),id+" "+key);
  }
});

test("rewound head, torso and limb hits have distinct flags, damage and unchanged sequence numbers",()=>{
  const {HEAD,TORSO,LIMB}=w.HIT_ZONE;
  for (const [zone,y,amount] of [[HEAD,1.64,60],[TORSO,1.15,28],[LIMB,.42,17]]) {
    const {room,a,b}=duel();
    const dy=y-ray.oy, length=Math.hypot(10,dy);
    b.player.x=5;
    room.tick();
    send(room,a,{...input,buttons:1});
    send(room,a,{...ray,renderTick:1,dy:dy/length,dz:10/length});
    const event=a.packets.find(p=>p.event===(zone===HEAD?w.EVENTS.HEADSHOT:w.EVENTS.HIT_CONFIRM));
    assert.equal(event.zone,zone);
    assert.equal(event.value,amount);
    assert.equal(event.seq,1);
    assert.equal(b.player.hp,100-amount);
    const frame=w.encodePacket(event);
    assert.equal(frame.byteLength,10);
    assert.equal(!!(new Uint8Array(frame)[1]&128),zone===LIMB);
    assert.equal(w.decodePacket(frame).zone,zone);
  }
  const hit={};
  for (const [y,zone] of [[1.1,HEAD],[.73,TORSO],[.2,LIMB]]) {
    assert.ok(Number.isFinite(hitDistance(0,y,-5,0,0,1,true,hit)));
    assert.equal(hit.zone,zone);
  }
  const {room,a,b}=duel();
  room.damage(a.player,b.player,100,LIMB,77);
  const kill=a.packets.find(p=>p.event===w.EVENTS.KILL);
  assert.deepEqual([kill.zone,kill.value,kill.seq],[LIMB,0,77]);
});

test("slot 15 uses knife reach, cover, facing and shared melee recovery",()=>{
  for (const [distance,wall,hp] of [[1.6,false,40],[2.2,false,100],[1.6,true,100]]) {
    const room=new FpsRoom({map:{...arena,boxes:wall?[[-1,0,.7,1,3,.9]]:[]},targetPlayers:2});
    const a=socket(room,{...hello,primary:15}),b=socket(room);
    Object.assign(a.player,{x:0,y:0,z:0,yaw:Math.PI});
    Object.assign(b.player,{x:0,y:0,z:distance,yaw:0});
    assert.ok(room.shoot(a.player,{...ray,weaponSlot:15}));
    assert.equal(b.player.hp,hp);
    assert.equal(room.shoot(a.player,{...ray,weaponSlot:15}),false);
    assert.equal(a.player.mag,0);
  }
});

test("private profiles migrate old saves, retain earned finishes and reject malformed or locked choices",()=>{
  const old=mergeProfile(null,{xp:500});
  delete old.skins; delete old.achievements; delete old.operatorId;
  const first=mergeProfile(old,{skins:{0:"olive",14:"tatreez"},achievements:["roots","stitch"],operatorId:3});
  const saved=mergeProfile(first,{achievements:["roots","slice"],skins:{15:"watermelon",0:"factory"}});
  assert.deepEqual(saved.skins,{0:"factory",14:"tatreez",15:"watermelon"});
  assert.deepEqual(saved.achievements,["roots","stitch","slice"]);
  assert.equal(saved.operatorId,3);
  assert.equal(saved.xp,500);
  assert.equal(first.skins[0],"olive");
  for (const bad of [{skins:null},{skins:[]},{skins:{19:"factory"}},{skins:{"01":"olive"}},
    {skins:{0:"gold"}},{skins:{1:42}},{skins:{0:"unknown"}},{operatorId:20},{operatorId:-1},{operatorId:"1"},
    {achievements:["stitch","stitch"]},{achievements:["unknown"]},{achievements:Array(16).fill("roots")},
    {achievements:"legend"},JSON.parse('{"skins":{"__proto__":"factory"}}')])
    assert.equal(mergeProfile(first,bad),null);
});

test("indexed movement matches the client at cell boundaries and with temporary cover",()=>{
  const map={...arena,boxes:[[8,0,-3,9,2,3],[-9,0,-3,-8,2,3],[0,0,0,2,.35,2]]};
  const room=new FpsRoom({map,targetPlayers:2});
  const cover=[-2,0,-1,-1,2,2];
  for (const temporary of [false,true,false]) {
    if (temporary) room.map.boxes.push(cover);
    else if (room.map.boxes.at(-1)===cover) room.map.boxes.pop();
    const client={...map,boxes:room.map.boxes.slice()};
    for (const moveX of [-1,1]) {
      const predicted={x:0,y:0,z:.5,grounded:true}, server={...predicted};
      times(80,()=>{
        movePlayer(predicted,{moveX},client);
        movePlayer(server,{moveX},room.map);
        assert.deepEqual(server,predicted);
      });
    }
  }
});

test("directory movement buffers landings, tolerates a missed ledge and lets a jump cancel a slide",()=>{
  const floor={width:30,depth:30,boxes:[]};
  const body=()=>({x:0,y:0,z:0,grounded:true,vy:0});
  const p=body();
  movePlayer(p,{buttons:w.BUTTONS.sprint|w.BUTTONS.crouch,moveX:1},floor);
  assert.ok(p.slide);
  movePlayer(p,{buttons:w.BUTTONS.crouch|w.BUTTONS.jump},floor);
  assert.ok(p.vy>0 && !p.crouch && !p.slide);
  const q={...body(),grounded:false,y:.06,vy:-2};
  movePlayer(q,{buttons:w.BUTTONS.jump},floor);
  assert.ok(q.grounded);
  movePlayer(q,{},floor);
  assert.ok(q.vy>0 && !q.grounded);
  for(const n of [2,5]) {
    const ledge={...body(),y:1};
    times(n,()=>movePlayer(ledge,{},floor));
    movePlayer(ledge,{buttons:w.BUTTONS.jump},floor);
    assert.equal(ledge.vy>0,n===2);
  }
});

test("spawn equipment is in place, locked after firing or damage, queued once on respawn",()=>{
  const {room,a,b}=duel(), p=a.player;
  const change=(primary,operatorId=0)=>send(room,a,{type:w.MSG_C2S_LOADOUT,primary,operatorId,secondary:5,attachments:0});
  const at=[p.x,p.y,p.z];
  change(1);assert.equal(p.primary,1);assert.deepEqual([p.x,p.y,p.z],at);
  assert.ok(room.shoot(p,{...ray,weaponSlot:1}));
  const mag=p.mag;
  change(3);change(7,2);
  assert.equal(p.primary,1);assert.equal(p.mag,mag);
  room.damage(b.player,p,p.hp);room.spawn(p);
  assert.equal(p.primary,7);assert.equal(p.operatorId,2);assert.equal(p.queued,null);
  room.damage(b.player,p,1);change(2);
  assert.equal(p.primary,7);assert.equal(p.hp,99);
  room.spawn(p);room.serverTick+=301;
  change(10);assert.equal(p.primary,10,"still on the spawn pad");
  p.x+=5;change(0);assert.equal(p.primary,10,"left the pad after grace");
});

test("server enforces classes, headshots, friendly fire, health, time, respawn and ability policy",()=>{
  const rules={minutes:0,target:100,health:150,headshots:true,regen:false,abilities:false,respawn:0,weapons:"snipers",friendlyFire:true};
  const {room,a,b}=duel({rules});
  const p=a.player,q=b.player;
  assert.equal(p.primary,3);assert.equal(q.hp,150);assert.equal(room.timeLeftSec,65535);
  send(room,a,{...input,weaponSlot:4});assert.equal(p.weapon,3);
  assert.equal(room.ability(p),false);
  room.damage(p,q,90,w.HIT_ZONE.TORSO);assert.equal(q.hp,150);
  room.damage(p,q,20,w.HIT_ZONE.HEAD);times(180,()=>room.tick());assert.equal(q.hp,130);
  q.team=p.team;room.tick();
  assert.ok(room.shoot(p,{...ray,weaponSlot:3,renderTick:room.serverTick}));
  assert.equal(q.hp,0);assert.equal(p.kills,0);room.tick();assert.equal(q.hp,150);
  assert.equal(room.terms.goal,100);
  for(const [mode,goal] of [["ffa",50],["hardpoint",400],["domination",400]]) {
    const r=new FpsRoom({mode,rules:{target:100,minutes:5,difficulty:"off"}});
    assert.equal(r.terms.goal,goal);assert.equal(r.timeLeftSec,300);assert.equal(r.players.length,0);
  }
});
