import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { FpsDirectory, internalDirectory, regionFor } from "../worker/fps-directory.js";
import { presenceMessage, privacyOf } from "../src/games/blockzero/privacy.js";
import { LiveRoom } from "../worker/fps-live.js";
import { FpsRoom, handleFps } from "../worker/fps-room.js";
import { fpsIce } from "../worker/fps-ice.js";
import { FpsProfile, mergeProfile } from "../worker/fps-profile.js";
import * as wire from "../worker/fps-protocol.js";
import { createAccount, deriveScopedScoreKey } from "../src/account.js";
import { fpsChatUrl, fpsMatchCard, inviteFpsChat } from "../src/invite.js";
import { createLobbySync } from "../src/games/blockzero/cloud-lobby.js";
import { createVoiceController, handoffFpsCall } from "../src/games/blockzero/comms.js";
import { createFpsNetClient } from "../src/games/blockzero/net.js";

const origin="https://arcade.botbento.com", app="https://app.botbento.com";
const trusted=new Set([origin]);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(t) {
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  const sql={exec:(q,...params)=>db.prepare(q).all(...params)};
  let now=123456, alarm=null;
  const storage={sql,getAlarm:async()=>alarm,setAlarm:async at=>{alarm=at;}};
  const dir=new FpsDirectory({storage});
  dir.now=()=>now;
  const limit={limit:async()=>({success:true})}, placements=[];
  const env={READS:limit,WRITES:limit,FPS_DIRECTORY:{idFromName:id=>id,get:()=>dir},
    FPS:{idFromName:id=>id,get:(id,opts)=>({fetch:req=>{
      placements.push({id,opts,req});
      return new Response(null,{status:204});
    }})}};
  function call(path,data,headers={},method=data?"POST":"GET") {
    const req=new Request(origin+"/v1/fps/"+path,{method,body:data?JSON.stringify(data):undefined,
      headers:{Origin:origin,"Content-Type":"application/json",...headers}});
    req.cf={country:"JO",continent:"AS"};
    return handleFps(req,env,trusted);
  }
  const json=async(...args)=>{
    const res=await call(...args);
    assert.ok(res.ok,"status "+res.status);
    return res.json();
  };
  const beat=(room,humanCount,extra={})=>internalDirectory(env,"heartbeat",{roomId:room.roomId,
    map:room.map,mode:room.mode,humanCount,botCount:0,reserved:0,closed:false,...extra});
  return {dir,call,json,env,placements,sql,beat,advance:ms=>{now+=ms;}};
}

test("public and private rooms survive directory eviction, expire after 60 seconds and never leak secrets",async t=>{
  const {json,call,sql,advance,dir}=fixture(t);
  const room=await json("servers",{name:"Crew",mode:"br",map:"skydeck",maxPlayers:100,botFill:false,voiceMode:"off"});
  const privateRoom=await json("servers",{visibility:"private",passcode:"pepper-123"});
  assert.equal(room.joinUrl,origin+"/blockzero.html#fps="+room.roomId+"&map=skydeck&mode=br");
  assert.equal(room.watchUrl,room.joinUrl.replace("#fps=","#watch="));
  assert.equal(room.region,"me");
  const raw=sql.exec("SELECT data FROM rooms WHERE id=?",privateRoom.roomId)[0].data;
  assert.equal(raw.includes("pepper-123"),false);
  assert.match(JSON.parse(raw).hash,/^[0-9a-f]{64}$/);
  assert.ok(!("hash" in privateRoom) && !("salt" in privateRoom));
  const fresh=new FpsDirectory({storage:dir.storage});
  fresh.now=dir.now;
  const {servers}=await (await fresh.fetch(new Request(origin+"/v1/fps/servers"))).json();
  assert.equal(servers.length,1);
  assert.equal(servers[0].roomId,room.roomId);
  assert.equal(servers[0].hasPasscode,false);
  assert.ok(!("ticket" in servers[0]));
  advance(60000);
  assert.equal((await json("servers")).servers.length,1);
  advance(1);
  await dir.alarm();
  assert.equal(sql.exec("SELECT * FROM rooms").length,0);
  assert.equal((await call("servers/join",{roomId:room.roomId})).status,404);
});

test("large team rooms stay on a supported map and mode when rotating",async t=>{
  const {call,json,beat}=fixture(t);
  const map="coastalmeridian";
  for(const mode of ["tdm","domination","br"]) {
    const room=await json("servers",{map,mode,maxPlayers:100});
    assert.equal(room.maxPlayers,100);
    assert.equal((await call("servers/ping/"+map+"/"+mode+"/"+room.roomId)).status,204);
    const next={roomId:room.roomId,map:"canyonoutpost",mode:"tdm"};
    assert.equal((await beat(room,1,next)).status,422);
    assert.equal((await beat(room,1,{...next,mode:"br"})).status,204);
  }
  assert.equal((await call("servers",{map,mode:"ffa",maxPlayers:25})).status,422);
  assert.equal((await call("servers",{map:"canyonoutpost",mode:"tdm",maxPlayers:25})).status,422);
  assert.equal((await call("servers",{map:"canyonoutpost",mode:"tdm",maxPlayers:24})).status,201);
});

test("room policy validation, bounded requests, trusted origins, preflight and internal-only routes",async t=>{
  const {call,env}=fixture(t);
  for (const body of [{maxPlayers:25},{maxPlayers:1},{maxPlayers:2.5},{mode:"br",maxPlayers:101},
    {botFill:0},{mode:"push"},{map:"other"},{voiceMode:"party"},{visibility:"friends"},
    {name:"<svg>"},{name:"x".repeat(9000)},{region:"unknown"},{passcode:"public"}])
    assert.equal((await call("servers",body)).status,422);
  assert.equal((await call("servers",{}, {Origin:"https://example.org"})).status,403);
  assert.equal((await call("heartbeat",{})).status,404);
  assert.equal((await call("authorize",{})).status,404);
  assert.equal((await call("quickplay")).status,405);
  const preflight=await call("servers",null,{},"OPTIONS");
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"),origin);
  env.WRITES={limit:async()=>({success:false})};
  assert.equal((await call("quickplay",{})).status,429);
  assert.equal((await call("ice")).status,429);
});

test("passcodes gate player and viewer upgrades, pin settings and route to the requested region",async t=>{
  const {json,call,placements}=fixture(t);
  const room=await json("servers",{visibility:"private",passcode:"night",map:"depot",mode:"ffa",
    maxPlayers:6,botFill:false,region:"apac",voiceMode:"off"});
  const {roomId}=room;
  for (const passcode of ["","no"]) assert.equal((await call("servers/join",{roomId,passcode})).status,403);
  const joined=await json("servers/join",{roomId,passcode:"night"});
  const headers={Upgrade:"websocket","X-Fps-Policy":"fake"};
  const path="depot/ffa/"+roomId;
  assert.equal((await call(path,null,headers)).status,403);
  headers["Sec-WebSocket-Protocol"]="bz1, ticket."+joined.ticket;
  assert.equal((await call("testsite/ffa/"+roomId,null,headers)).status,404);
  assert.equal((await call(path,null,headers)).status,204);
  assert.equal(placements.length,1);
  const {req,opts}=placements[0];
  assert.deepEqual(opts,{locationHint:"apac"});
  assert.equal(req.headers.get("Sec-WebSocket-Protocol"),"bz1");
  assert.deepEqual(JSON.parse(req.headers.get("X-Fps-Policy")),{maxPlayers:6,voiceMode:"off",botFill:false,locked:true,visibility:"private",rules:{}});
  assert.equal((await call("servers/ping/"+path)).status,204);
  assert.equal(placements[1].id,placements[0].id);
  assert.equal(regionFor({continent:"NA",longitude:-122}),"wnam");
  assert.equal(regionFor({continent:"NA",longitude:-75}),"enam");
  assert.equal(regionFor({continent:"EU",longitude:22}),"eeur");
});

test("Quick Play prioritizes humans and measured RTT, skips reserved, full, closed and stale rooms",async t=>{
  const {json,beat,advance}=fixture(t);
  const target={map:"depot",mode:"hardpoint",maxPlayers:4};
  const a=await json("servers",{...target,region:"weur"});
  const b=await json("servers",{...target,region:"me"});
  await json("servers",{...target,visibility:"private"});
  await beat(a,2,{botCount:2});
  const pick=()=>json("quickplay",{...target,pings:{weur:85,me:32}});
  assert.equal((await pick()).roomId,a.roomId);
  await beat(b,1);
  assert.equal((await pick()).roomId,b.roomId);
  await beat(b,3,{reserved:1});
  assert.equal((await pick()).roomId,a.roomId);
  await beat(b,4);
  await beat(a,1,{closed:true});
  const c=await pick();
  assert.ok(![a.roomId,b.roomId].includes(c.roomId));
  assert.equal(c.visibility,"public");
  assert.notEqual((await json("quickplay",{mode:"br"})).roomId,c.roomId);
  advance(60001);
  assert.notEqual((await pick()).roomId,c.roomId);
});

const hello={type:wire.MSG_C2S_HELLO,name:"River",primary:0,secondary:4,team:0,spectate:false};
function join(room,packet=hello) {
  const socket={send(){},close(code){this.code=code;}};
  room.connect(socket);
  room.receive(socket,wire.encodePacket(packet));
  return socket;
}
test("live heartbeats on join, disconnect, resume and leave count seats, bots and spectators separately",async t=>{
  const {env,json,advance}=fixture(t);
  const info=await json("servers",{maxPlayers:2});
  const room=new FpsRoom({room:info.roomId,maxPlayers:2,targetPlayers:2});
  room.env=env;
  const counts=async()=>{
    await tick();
    const {humanCount,botCount,open}= (await json("servers")).servers[0];
    return [humanCount,botCount,open];
  };
  const a=join(room), b=join(room), watch=join(room,{...hello,spectate:true});
  assert.deepEqual(await counts(),[2,0,false]);
  const p=room.clients.get(a).player;
  p.kills=7;
  const token=p.token;
  room.disconnect(a);
  assert.deepEqual(await counts(),[1,0,false]);
  const resumed=join(room,{type:wire.MSG_C2S_RESUME,resumeToken:token});
  assert.equal(room.clients.get(resumed).player,p);
  assert.equal(p.kills,7);
  assert.notEqual(p.token,token);
  room.disconnect(b,1000,"",true);
  assert.deepEqual(await counts(),[1,1,true]);
  advance(40000);
  room.tick();
  await tick();
  advance(30000);
  assert.deepEqual(await counts(),[1,1,true]);
  room.disconnect(resumed,1000,"",true);
  room.disconnect(watch,1000,"",true);
  assert.deepEqual(await counts(),[0,2,true]);
});

test("bot fill and voice policy are authoritative without a directory binding",()=>{
  for (const voiceMode of ["off","team"]) {
    const room=new FpsRoom({botFill:false,voiceMode,maxPlayers:2});
    assert.equal(room.players.length,0);
    const a=join(room);
    join(room);
    assert.equal(join(room).code,4003);
    room.receive(a,wire.encodePacket({type:wire.MSG_C2S_VOICE_STATE,enabled:1,channel:wire.VOICE.ALL,speaking:0}));
    const peer=room.clients.get(a);
    assert.equal(peer.enabled,voiceMode==="off"?0:1);
    if (voiceMode==="team") assert.equal(peer.channel,wire.VOICE.TEAM);
    room.disconnect(a,1000,"",true);
    assert.equal(room.players.length,1);
  }
  const br=new FpsRoom({mode:"br",botFill:false});
  join(br); br.serverTick=30*45; br.tick();
  assert.equal(br.ended,false);
  const opponent=join(br);
  assert.ok(br.clients.has(opponent));
  br.serverTick+=30*20+1;
  assert.equal(join(br).code,4003);
  br.disconnect(opponent,1000,"",true);
  br.tick();
  assert.equal(br.ended,true);
});

test("BotBento chat and call handoffs use the exact app origin and never share admission tokens",()=>{
  const room={roomId:"abc",map:"depot",mode:"tdm",voiceMode:"team",ticket:"never",passcode:"never"};
  const card=fpsMatchCard(room), messages=[];
  const frame={parent:{postMessage:(...args)=>messages.push(args)}};
  inviteFpsChat(frame,room);
  handoffFpsCall(frame,{roomCode:"abc",mapId:"depot",mode:"tdm",resumeToken:"never"},wire.VOICE.TEAM);
  assert.deepEqual(messages[0],[{type:"botbento.arcade.match.v1",card},app]);
  assert.equal(messages[1][0].type,"botbento.arcade.call.v1");
  assert.equal(messages[1][1],app);
  assert.ok(!JSON.stringify(messages).includes("never"));
  const url=new URL(fpsChatUrl(room));
  assert.equal(url.origin,app);
  assert.equal(url.searchParams.get("arcadeInvite"),card.joinUrl);
  assert.equal(url.searchParams.get("voice"),"team");
  inviteFpsChat({open:(...args)=>messages.push(args)},room);
  assert.deepEqual(messages[2],[url.href,"_blank","noopener,noreferrer"]);
  assert.throws(()=>fpsMatchCard({...room,roomId:"foo&watch=bar"}));
});

test("ICE route defaults to STUN and exposes only ephemeral Cloudflare TURN credentials",async t=>{
  const {call}=fixture(t);
  const fallback=await call("ice");
  assert.match(fallback.headers.get("Cache-Control"),/no-store/);
  const stun=await fallback.json();
  assert.deepEqual(stun,{iceServers:[{urls:"stun:stun.cloudflare.com:3478"}]});
  const secrets={CF_TURN_TOKEN_ID:"abc",CF_TURN_API_TOKEN:"secret"};
  const relay={urls:["turn:turn.cloudflare.com:3478?transport=udp","turns:turn.cloudflare.com:5349?transport=tcp"],
    username:"expires",credential:"temporary"};
  const result=await fpsIce(secrets,async(url,opts)=>{
    assert.equal(url,"https://rtc.live.cloudflare.com/v1/turn/keys/abc/credentials/generate-ice-servers");
    assert.equal(opts.headers.Authorization,"Bearer secret");
    assert.equal(opts.method,"POST");
    assert.equal(JSON.parse(opts.body).ttl,1200);
    return Response.json({iceServers:[{...relay,secret:"secret",urls:[...relay.urls,"turn:other.test:443","turn:turn.cloudflare.com:53?transport=udp"]}]});
  });
  assert.deepEqual(await result.json(),{iceServers:[...stun.iceServers,relay]});
  for (const fail of [()=>{throw Error();},()=>new Response(null,{status:503}),()=>Response.json({})])
    assert.deepEqual(await (await fpsIce(secrets,fail)).json(),stun);
});

test("embedded sign-in merges cloud progress, Gunsmith and settings, queues edits and isolates sign-out",async t=>{
  const win=new EventTarget(), abort=new AbortController();
  win.location={origin,href:origin+"/blockzero.html"};
  win.parent={postMessage(){}};
  const account=createAccount(null,win,abort.signal);
  const storage=new Map();
  const store={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
  const build={name:"River",primary:2,secondary:4,attachments:0x449};
  const cloud=mergeProfile(null,{xp:700,rank:6,builds:[build],settings:{fov:110}});
  const saves=new Map();
  const sync=createLobbySync({account,url:origin,storage:store,initial:{xp:80,builds:[{...build,name:"Guest"}]},
    fetchImpl:async(url,opts)=>{
      const key=opts.headers.Authorization;
      assert.match(key,/^Device [a-f0-9]{48}$/);
      if (opts.method==="PATCH") saves.set(key,mergeProfile(saves.get(key),JSON.parse(opts.body)));
      return Response.json(saves.get(key)??mergeProfile(null,{}));
    }});
  t.after(()=>{abort.abort(); return sync.destroy();});
  await sync.ready;
  const guestKey="Device "+storage.get("blockzero.device.v1");
  assert.equal(saves.get(guestKey).xp,80);
  const seed="a".repeat(48);
  const accountKey="Device "+await deriveScopedScoreKey(seed,"blockzero/profile");
  saves.set(accountKey,cloud);
  win.dispatchEvent(Object.assign(new Event("message"),{origin:app,source:win.parent,
    data:{type:"botbento.arcade.account.v1",displayName:"Player",scoreSeed:seed}}));
  sync.save({settings:{audio:.3},kills:8});
  await sync.ready;
  assert.equal(sync.profile.xp,700);
  assert.equal(sync.profile.rank,6);
  assert.equal(sync.profile.settings.fov,110);
  assert.equal(sync.profile.settings.audio,.3);
  assert.deepEqual(sync.profile.builds.map(b=>b.name),["River","Guest"]);
  assert.ok(sync.save({xp:810}));
  assert.equal(sync.save({xp:-1}),false);
  await sync.flush();
  assert.equal(saves.get(accountKey).xp,810);
  assert.equal(saves.get(guestKey).xp,80);
  account.signOut();
  await sync.ready;
  assert.equal(sync.profile.xp,80);
});

test("a late load cannot overwrite another identity, transient save errors can be retried",async t=>{
  let listener,key="a",release,fail=true;
  const account={listen(fn){listener=fn;fn({displayName:"A"});return ()=>{};},scopedScoreKey:async()=>key.repeat(48)};
  const sync=createLobbySync({account,url:origin,fetchImpl:async(url,opts)=>{
    if (opts.headers.Authorization==="Device "+"a".repeat(48)) await new Promise(r=>{release=r;});
    if (opts.method==="PATCH" && fail) return new Response(null,{status:503});
    return Response.json(mergeProfile(null,opts.body?JSON.parse(opts.body):{xp:1}));
  }});
  t.after(()=>sync.destroy());
  const first=sync.ready;
  await tick(); key="b"; listener({displayName:"B"});
  await sync.ready; release(); await first;
  assert.equal(sync.profile.displayName,"B");
  fail=false; sync.save({xp:55}); await sync.flush();
  assert.equal(sync.profile.xp,55);
});

test("private reconnect retains the upgrade ticket and rotates the seat token",{timeout:3000},async t=>{
  const room=new FpsRoom({targetPlayers:2}), connections=[];
  let active;
  class Link {
    constructor(url,protocols) {
      active=this;
      connections.push({url,protocols});
      this.peer={send:data=>queueMicrotask(()=>this.onmessage({data})),close:code=>queueMicrotask(()=>this.onclose({code}))};
      room.connect(this.peer);
      queueMicrotask(()=>this.onopen());
    }
    send(bytes){room.receive(this.peer,bytes);}
    close(code){room.disconnect(this.peer,code);}
  }
  const ticket="a".repeat(32);
  await new Promise(resolve=>{
    let first;
    const client=createFpsNetClient({url:origin,ticket,room:"private",WebSocketImpl:Link,onWelcome:msg=>{
      if (!first) { first=msg; active.close(1006); return; }
      assert.equal(msg.playerId,first.playerId);
      assert.notEqual(msg.resumeToken,first.resumeToken);
      resolve();
    }});
    t.after(()=>client.close());
  });
  assert.equal(connections.length,2);
  assert.deepEqual(connections[0],connections[1]);
  assert.deepEqual(connections[0].protocols,["bz1","ticket."+ticket]);
  assert.ok(!connections[0].url.includes(ticket));
});

test("voice waits for ICE, restarts from the offerer, accepts a second answer and restores listener state",async t=>{
  let listener,peer,started=0,answers=0,fetches=0;
  const offers=[];
  const track={stop(){}};
  class Peer {
    constructor(config){peer=this;this.config=config;this.signalingState="stable";}
    addTransceiver(){}
    async createOffer(opts){offers.push(opts);return {type:"offer",sdp:"audio"};}
    async setLocalDescription(d){this.localDescription=d;this.signalingState="have-local-offer";}
    async setRemoteDescription(d){answers++;this.remoteDescription=d;this.signalingState="stable";}
    restartIce(){started++;}
    close(){}
  }
  class Audio {
    resume(){return Promise.resolve();}
    close(){return Promise.resolve();}
    createMediaStreamSource(){return {connect(){},disconnect(){}};}
    createAnalyser(){return {disconnect(){}};}
  }
  for (const [key,value] of Object.entries({navigator:{mediaDevices:{getUserMedia:async()=>({
    getTracks:()=>[track],getAudioTracks:()=>[track]})}},RTCPeerConnection:Peer,AudioContext:Audio})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if (old) Object.defineProperty(globalThis,key,old); else delete globalThis[key];});
  }
  const net={welcome:{playerId:1,team:1},status:{state:"connected"},setVoiceState:()=>true,
    sendVoiceSignal:()=>true,muteVoice:()=>true,subscribeComms(fn){listener=fn;return ()=>{};}};
  const iceServers=[{urls:"turn:turn.cloudflare.com:3478",username:"a",credential:"b"}];
  const voice=createVoiceController({net,fetchImpl:async url=>{
    assert.equal(url,"/v1/fps/ice"); fetches++; return Response.json({iceServers});
  }});
  t.after(()=>voice.destroy());
  assert.equal(fetches,0);
  await voice.enableVoice();
  listener.onVoiceState({senderId:1,self:1});
  listener.onVoiceState({senderId:2,senderTeam:1,canSend:1,canReceive:1,version:42,enabled:1});
  await tick();
  assert.deepEqual(peer.config.iceServers,iceServers);
  const answer=()=>listener.onVoiceSignal({senderId:2,version:42,kind:"answer",payload:{type:"answer",sdp:"audio"}});
  answer(); await tick();
  peer.iceConnectionState="failed"; peer.oniceconnectionstatechange();
  await new Promise(r=>setTimeout(r,15));
  assert.equal(started,1);
  assert.deepEqual(offers,[undefined,{iceRestart:true}]);
  answer(); await tick(); assert.equal(answers,2);
  peer.iceConnectionState="connected"; peer.oniceconnectionstatechange();
  voice.toggleMute(2);
  listener.onStatus({state:"reconnecting"});
  assert.equal(voice.enabled,false);
  listener.onWelcome();
  await tick();
  assert.equal(fetches,2);
  assert.equal(voice.enabled,true);
  assert.ok(voice.isMuted(2));
});

test("public occupancy excludes identities and unlisted rooms, probing is gone",async t=>{
  const {call,json,beat,sql}=fixture(t);
  const players=[{handle:"probe",displayName:"Never",accountId:"secret-id"}];
  const listed=await json("servers",{name:"@probe",visibility:"public"});
  for (const room of [listed,await json("servers",{visibility:"open"}),await json("servers",{visibility:"private",passcode:"hidden"})]) {
    assert.equal((await beat(room,1,{players})).status,204);
  }
  for (const method of ["GET","POST"]) assert.equal((await call("friends-playing?handles=probe",null,{},method)).status,403);
  assert.doesNotMatch(JSON.stringify(sql.exec("SELECT data FROM rooms")),/players|handle|secret-id|Never/);
  const {servers}=await json("servers");
  assert.deepEqual(servers.map(s=>s.roomId),[listed.roomId]);
  assert.doesNotMatch(JSON.stringify([servers,await json("quickplay",{})]),/probe|Never|secret-id|handle|accountId|private|ticket/);
  assert.equal((await call("servers",{visibility:"open",passcode:"hidden"})).status,422);
  assert.equal((await call("servers",{rules:{respawn:1}})).status,422);
});

test("room heartbeats contain anonymous counts even for legacy clients",async t=>{
  const {json,env}=fixture(t), room=await json("servers",{});
  const game=new FpsRoom({visibility:"public",room:room.roomId,botFill:false});
  const beats=[];
  game.env={FPS_DIRECTORY:{...env.FPS_DIRECTORY,get:()=>({fetch:async req=>beats.push(await req.json())})}};
  const s={send(){},close(){}};
  const hello=wire.encodePacket({type:wire.MSG_C2S_HELLO,name:"Never",operatorId:0,handle:"t.a",primary:0,secondary:4});
  assert.equal(Buffer.from(hello).includes("t.a"),false);
  const legacy=Uint8Array.from([...new Uint8Array(hello),3,116,46,97]);
  assert.equal(wire.decodePacket(legacy).handle,undefined);
  game.connect(s);game.receive(s,legacy);
  await tick();
  game.disconnect(s,1000,"",true);await tick();
  assert.equal(beats[0].humanCount,1); assert.equal(beats.at(-1).humanCount,0);
  assert.doesNotMatch(JSON.stringify(beats),/players|handle|accountId|Never|t\.a/);
});

test("directory rotation preserves voice, admission, team choices and rule preferences",async t=>{
  const {rotationPacket}=await import("../src/games/blockzero/rules.js");
  const {json,env,call,placements}=fixture(t);
  const rules={difficulty:"beginner",botCount:3,health:60,minutes:5,respawn:4,weapons:"snipers",target:75};
  const info=await json("quickplay",{rules});
  assert.deepEqual(info.rules,rules);
  assert.equal((await json("quickplay",{rules})).roomId,info.roomId);
  const room=new LiveRoom({room:info.roomId,rules,maxPlayers:12,voiceMode:"team"});
  room.env=env;
  const a=join(room,{...hello,team:1}),b=join(room,{...hello,team:1}),watch=join(room,{...hello,spectate:true});
  const clients=[a,b].map(s=>room.clients.get(s)),tokens=clients.map(c=>c.player.token),sides=clients.map(c=>c.player.team);
  for (const c of clients) room.voiceState(c,{enabled:1,channel:wire.VOICE.TEAM,speaking:0});
  const version=clients[0].links.get(clients[1].voiceId);
  assert.ok(version);
  const change=rotationPacket({map:"skydeck",mode:"hardpoint",difficulty:"expert",swap:true},true);
  room.finish(1);room.receive(watch,change);room.receive(b,change);assert.ok(room.ended);
  room.receive(a,change);await tick();
  assert.equal(room.ended,false);assert.equal(room.map.id,"skydeck");assert.equal(room.mode,"hardpoint");
  for (const [i,c] of clients.entries()) {
    assert.equal(c.player.team,3-sides[i]);assert.equal(c.enabled,1);assert.equal(c.player.token,tokens[i]);
    assert.equal(room.sessions.get(tokens[i]),c.player);assert.equal(c.player.hp,60);
  }
  assert.equal(room.players.length,5);assert.equal(room.clients.size,3);
  assert.equal(clients[0].links.get(clients[1].voiceId),version);
  const listed=(await json("servers")).servers[0];
  assert.equal(listed.map,"skydeck");assert.equal(listed.rules.difficulty,"expert");
  assert.equal((await call("skydeck/hardpoint/"+info.roomId,null,{Upgrade:"websocket"})).status,204);
  assert.equal(placements.at(-1).id,info.roomId);
  room.finish(1);for(let i=0;i<239;i++)room.tick();assert.ok(room.ended);
  room.tick();assert.equal(room.map.id,"spiredistrict");assert.equal(room.clients.get(a).player.team,3-sides[0]);
  await tick();
});

test("presence probing is forbidden and listings never expose identity or nonpublic rows",async t=>{
  const {call,json,beat,advance,dir,sql}=fixture(t);
  const players=[{handle:"tom",displayName:"Tom",secret:"never"},{handle:"zoe",displayName:"Zoe"}];
  const open=await json("servers",{visibility:"open",maxPlayers:2,rules:{difficulty:"hardened",minutes:15,target:100,botCount:1}});
  const listed=await json("servers",{visibility:"public",rules:{difficulty:"off"}});
  const hidden=await json("servers",{visibility:"private",passcode:"invisible"});
  await beat(open,2,{players});
  await beat(listed,1,{players:[{handle:"aya",displayName:"Aya"}]});
  await beat(hidden,1,{players:[{handle:"private",displayName:"Hidden"}]});
  const path="friends-playing?handles=tom,aya,private";
  for(const query of [path,"friends-playing","friends-playing?handles=*"]) {
    assert.equal((await call(query)).status,403);
    assert.equal((await call(query,{})).status,403);
    assert.equal((await dir.fetch(new Request(origin+"/v1/fps/"+query))).status,403);
  }
  assert.equal(listed.botFill,false);
  assert.equal(open.rules.difficulty,"hardened");
  assert.equal((await json("servers/join",{roomId:open.roomId})).open,false);
  for (const row of sql.exec("SELECT data FROM rooms")) assert.ok(!("players" in JSON.parse(row.data)));
  // Old rows could contain a full roster or have an out-of-date listing bit.
  sql.exec("UPDATE rooms SET listed=1, data=json_set(data,'$.accountId','account','$.players','aya','$.ticket','secret')");
  const {servers}=await json("servers");
  assert.deepEqual(servers.map(r=>r.roomId),[listed.roomId]);
  assert.doesNotMatch(JSON.stringify(servers),/players|secret|accountId|aya|invisible|ticket|private|hash|salt|handle/);
  assert.equal((await call("servers",{visibility:"open",passcode:"hidden"})).status,422);
  assert.equal((await call("servers",{rules:{respawn:1}})).status,422);
  advance(61000);assert.deepEqual((await json("servers")).servers,[]);
});

test("HELLO handles never reach the room heartbeat, even for open rooms",async t=>{
  const {json,env,sql}=fixture(t);
  const room=await json("servers",{visibility:"open"});
  const game=new FpsRoom({visibility:room.visibility,room:room.roomId,botFill:false});
  game.env=env;
  const s={send(){},close(){}};
  game.connect(s);game.receive(s,wire.encodePacket({type:wire.MSG_C2S_HELLO,name:"@fake",handle:"t.a",primary:0,secondary:4}));
  await tick();
  const read=()=>JSON.parse(sql.exec("SELECT data FROM rooms WHERE id=?",room.roomId)[0].data);
  assert.equal(read().humanCount,1);
  assert.equal(game.clients.get(s).player.name,"Operator");
  assert.doesNotMatch(JSON.stringify(read()),/t\.a|fake|players/);
  game.disconnect(s,1000,"",true);await tick();
  assert.equal(read().humanCount,0);
});

test("saved privacy gates invitations and produces scoped, expiring WebSocket grants",async t=>{
  const {env,json,call,sql,placements,advance}=fixture(t);
  const auth={Authorization:"Device "+"b".repeat(48)};
  const profile=new FpsProfile({storage:{sql}});
  env.FPS_PROFILE={idFromName:key=>key,get:()=>profile};
  const settings={presenceVisibility:"hidden",voicePrivacy:"muted",showPublicHandle:false,
    allowSpectators:false,defaultRoomJoin:"invite_only",allowInvitesFrom:"nobody"};
  for(const k of Object.keys(settings)) assert.equal((await call("profile",{settings:{[k]:"forged"}},auth,"PATCH")).status,422);
  await json("profile",{operatorId:7,settings},auth,"PATCH");
  const restored=await json("profile",null,auth);
  assert.deepEqual(privacyOf(restored.settings),settings);
  assert.equal(restored.operatorId,7);
  const {roomId,visibility}=await json("servers",{map:"spiredistrict"},auth);
  assert.equal(visibility,"private");
  assert.deepEqual((await json("servers")).servers,[]);
  const spoof={"X-Fps-Privacy":JSON.stringify({voicePrivacy:"everyone",invitedByFriend:true}),"X-Fps-Contact":"verified"};
  assert.equal((await call("access",{roomId},spoof)).status,401);
  const invitation={roomId,invitation:true,friend:true};
  assert.equal((await call("servers/join",invitation,{...auth,...spoof})).status,409);
  const {access}=await json("access",{roomId,privacy:{voicePrivacy:"everyone"}},{...auth,...spoof});
  const headers={Upgrade:"websocket",...spoof,"Sec-WebSocket-Protocol":"bz1, access."+access};
  const path="spiredistrict/tdm/"+roomId;
  assert.equal((await call("spiredistrict/tdm/other",null,headers)).status,403);
  assert.equal((await call(path,null,headers)).status,204);
  const forwarded=placements.at(-1).req.headers;
  assert.equal(forwarded.get("Sec-WebSocket-Protocol"),"bz1");
  assert.deepEqual(JSON.parse(forwarded.get("X-Fps-Privacy")),settings);
  assert.ok(!forwarded.has("Authorization"));
  await call("spiredistrict/tdm/other",null,{...spoof,Upgrade:"websocket"});
  assert.ok(!placements.at(-1).req.headers.has("X-Fps-Privacy"));
  await json("profile",{settings:{allowInvitesFrom:"friends",defaultRoomJoin:"open_friends"}},auth,"PATCH");
  assert.equal((await json("servers",{},auth)).visibility,"open");
  assert.equal((await call("servers/join",invitation,{...auth,...spoof})).status,409);
  env.BOTBENTO_CONTACTS={matchContext:async()=>({peer:"e".repeat(32),invitedByFriend:true})};
  assert.equal((await json("servers/join",invitation,auth)).roomId,roomId);
  await json("profile",{settings:{allowInvitesFrom:"nobody"}},auth,"PATCH");
  assert.equal((await call("servers/join",invitation,auth)).status,409);
  advance(3600001);
  assert.equal((await call(path,null,headers)).status,403);
  assert.deepEqual(sql.exec("SELECT token FROM grants"),[]);
});

test("voice, verified handles, spectators and reconnects obey both room implementations",()=>{
  for(const Room of [FpsRoom,LiveRoom]) {
    const room=new Room({map:"spiredistrict",voiceMode:"all",targetPlayers:6,botFill:false});
    const join=(privacy,options={})=>{
      const s={send(){},close(code){this.code=code;}};
      room.connect(s,{privacy});
      const c=room.clients.get(s);
      room.join(c,{type:wire.MSG_C2S_HELLO,primary:0,secondary:4,name:"Test",team:1,handle:"spoof",...options});
      return c;
    };
    const watch=join(null,{spectate:true});
    const a=join({allowSpectators:false,voicePrivacy:"muted",showPublicHandle:true,handle:"host"}, {name:"@spoof"});
    assert.equal(a.player.name,"@host");
    assert.equal(watch.socket.code,4003);
    assert.equal(join(null,{spectate:true}).socket.code,4003);
    const b=join({voicePrivacy:"everyone",peer:"a".repeat(32)},{team:2});
    const enable=c=>room.voiceState(c,{enabled:1,speaking:1,channel:wire.VOICE.ALL});
    enable(a);enable(b);
    assert.equal(a.enabled,0);
    const token=a.player.token;
    room.disconnect(a.socket);
    const resumed=join(null,{type:wire.MSG_C2S_RESUME,resumeToken:token});
    enable(resumed);assert.equal(resumed.enabled,0);
    assert.equal(join(null,{spectate:true}).socket.code,4003);
    const team=join({voicePrivacy:"team"});
    enable(team);assert.equal(team.channel,wire.VOICE.TEAM);
    assert.ok(!room.canTalk(b,team) && !room.canTalk(team,b));
    const contact=join({voicePrivacy:"friends",contacts:[b.privacy.peer]});
    enable(contact);
    assert.ok(room.canTalk(b,contact) && room.canTalk(contact,b));
    assert.ok(!room.canTalk(team,contact) && !room.canTalk(contact,team));
    for (const s of room.clients.keys()) room.disconnect(s,1000,"",true);
  }
});

test("BotBento presence allows only safe room metadata and targets the trusted host",()=>{
  const room={roomId:"bz_me_"+"7".repeat(32),visibility:"open",map:"spiredistrict",mode:"tdm",
    humanCount:6,maxPlayers:12,open:true,players:["never"],handle:"never",ticket:"never",accountId:"never"};
  for(const visibility of ["private",undefined]) assert.equal(presenceMessage("playing",{}, {...room,visibility}),null);
  assert.equal(presenceMessage("playing",{},{...room,hasPasscode:true}),null);
  for(const state of ["idle","playing","lobby"]) assert.equal(presenceMessage(state,{presenceVisibility:"hidden"},room),null);
  const data=presenceMessage("playing",{presenceVisibility:"friends"},room);
  assert.deepEqual(data,{type:"botbento.arcade.presence.v1",game:"blockzero",state:"playing",roomId:room.roomId,
    map:"spiredistrict",mode:"tdm",visibility:"open",open:true,humanCount:6,maxPlayers:12});
  assert.equal(presenceMessage("playing",{defaultRoomJoin:"invite_only"},room).roomId,null);
  const win=new EventTarget(),messages=[],abort=new AbortController();
  win.location={origin,href:origin+"/blockzero.html"};
  win.parent={postMessage:(...args)=>messages.push(args)};
  const account=createAccount(null,win,abort.signal);
  assert.equal(account.publishPresence(data),false);
  win.dispatchEvent(Object.assign(new Event("message"),{origin:app,source:win.parent,
    data:{type:"botbento.arcade.account.v1",handle:"tester",displayName:"Player",scoreSeed:"d".repeat(48)}}));
  assert.equal(account.publishPresence({...data,visibility:"private"}),false);
  assert.equal(account.publishPresence({...data,hasPasscode:true}),false);
  assert.ok(account.publishPresence({...data,ticket:"never",accountId:"never",handle:"never"}));
  assert.deepEqual(messages.at(-1),[data,app]);
  abort.abort();
});
