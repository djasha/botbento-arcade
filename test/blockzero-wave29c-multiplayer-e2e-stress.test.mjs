// CPU-only. The edge, both WebSocket protocols, match clocks and SQLite queries
// are production code. Only the runtime, transport and display live in this file.
import test from "node:test";
import assert from "node:assert/strict";
import {getEventListeners,setMaxListeners} from "node:events";
import {register} from "node:module";
import {DatabaseSync} from "node:sqlite";
import {setImmediate as turn} from "node:timers/promises";
import {FpsRoom,wallDistance} from "../worker/fps-room.js";
import {LiveRoom} from "../worker/fps-live.js";
import {FpsParty} from "../worker/fps-party.js";
import * as wire from "../worker/fps-protocol.js";
import {siteOrigin as url} from "../worker/site.js";
import {connectParty} from "../src/party-client.js";
import {createParty} from "../src/games/blockzero/party.js";
import {createFpsLobby} from "../src/games/blockzero/cloud-lobby.js";
import {createNetSession} from "../src/games/blockzero/netmatch.js";
import {createDirectorySession} from "../src/games/blockzero/directory-match.js";
import {createFpsNetClient} from "../src/games/blockzero/net.js";
import {dropSocket, launchOrder} from "../src/games/blockzero/live.js";
import {MAX_ATTEMPTS} from "../src/games/blockzero/netlink.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {BTN, random} from "../src/games/blockzero/sim.js";
import {BREAK_SECONDS, isBattle} from "../src/games/blockzero/rules.js";
import {defaultLoadout} from "../src/games/blockzero/weapons.js";

// Supply the Workers base class only. Exercise the actual routing and Arena.
register("data:text/javascript,"+encodeURIComponent(`export const resolve=(id,ctx,next)=>id==="cloudflare:workers"
  ? {url:"data:text/javascript,export class DurableObject { constructor(ctx,env){this.ctx=ctx; this.env=env;} }",shortCircuit:true}
  : next(id,ctx);`));
const {default:worker, Arena, FpsDirectory, FpsProfile}=await import("../worker/arcade.js");

function replace(t,target,props) {
  for (const [name,value] of Object.entries(props)) {
    const old=Object.getOwnPropertyDescriptor(target,name);
    Object.defineProperty(target,name,{value,writable:true,configurable:true});
    t.after(()=>old?Object.defineProperty(target,name,old):delete target[name]);
  }
}

// One timeline for browser timers, packets in transit and the room's own
// deadline scheduler. Run equal deadlines in insertion order, including zero.
function clock(t) {
  let time=1_000_000, serial=0;
  const jobs=new Map(), now=()=>time;
  function schedule(fn,ms=0,every=0) {
    jobs.set(++serial,{fn,at:time+ms,every});
    return serial;
  }
  function advance(ms=0) {
    const end=time+ms;
    for (;;) {
      let next, id;
      for (const [key,job] of jobs) if (job.at<=end && (!next || job.at<next.at)) {next=job; id=key;}
      if (!next) break;
      time=next.at;
      if (next.every) next.at+=next.every;
      else jobs.delete(id);
      next.fn();
    }
    time=end;
  }
  replace(t,Date,{now});
  replace(t,performance,{now});
  replace(t,Math,{random:random(29)});
  replace(t,globalThis,{setTimeout:schedule,setInterval:(fn,ms)=>schedule(fn,ms,ms),
    clearTimeout:id=>jobs.delete(id),clearInterval:id=>jobs.delete(id)});
  return {advance,now,jobs};
}

function state(t) {
  const db=new DatabaseSync(":memory:"), sockets=new Map(), values=new Map();
  t.after(()=>db.close());
  let alarm=null;
  const sql={exec(query,...args) {
    const rows=db.prepare(query).all(...args);
    rows.toArray=()=>rows;
    return rows;
  }};
  return {
    storage:{sql,getAlarm:()=>alarm,setAlarm:at=>{alarm=at;},
      async get(key) {return structuredClone(values.get(key));},
      async put(key,value) {values.set(key,structuredClone(value));},
      async deleteAll() {values.clear();},
    },
    acceptWebSocket(ws,tags=[]) {sockets.set(ws,tags); ws.owner=this.object;},
    getTags:ws=>sockets.get(ws),
    getWebSockets:tag=>[...sockets.keys()].filter(ws=>ws.readyState===1 && (!tag || sockets.get(ws).includes(tag))),
  };
}

const copy=data=>typeof data==="string"?data:data instanceof ArrayBuffer?data.slice(0):data.slice().buffer;
const type=data=>data instanceof ArrayBuffer?new Uint8Array(data)[0]:null;

// A server can send before the HTTP upgrade has returned (Arcade welcome).
// Copy views at send time: both snapshot writers reuse their backing buffers.
class ServerSocket {
  readyState=1; bufferedAmount=0; events={}; queued=[];
  accept() {}
  serializeAttachment(data) {this.data=structuredClone(data);}
  deserializeAttachment() {return structuredClone(this.data);}
  addEventListener(name,fn) {this.events[name]=fn;}
  receive(data) {
    if (this.readyState!==1) return;
    if (this.owner) this.owner.webSocketMessage(this,data);
    else this.events.message({data});
  }
  emit(event) {
    if (this.client) this.client.deliver(event);
    else this.queued.push(event);
  }
  send(data) {this.emit({data:copy(data)});}
  close(code=1000,reason="") {
    if (this.readyState!==1) return;
    this.readyState=3;
    this.emit({code,reason});
    if (this.owner) this.owner.webSocketClose(this,code);
    else this.events.close?.({code,reason});
  }
}

function service(t,Room=LiveRoom) {
  const time=clock(t), pending=[], lines=[];
  const document=Object.assign(new EventTarget(),{visibilityState:"visible",hidden:false});
  const window=Object.assign(new EventTarget(),{document,location:new URL(url)});
  // Independent tabs share these event targets. Each live client adds one wake listener.
  setMaxListeners(20,window,document);
  const limit={limit:()=>({success:true})};
  const env={READS:limit,WRITES:limit,FPS_TARGET:6};
  function namespace(Class) {
    const objects=new Map();
    return {idFromName:id=>id,objects,get(id) {
      if (!objects.has(id)) {
        const ctx=state(t);
        ctx.object=new Class(ctx,env);
        objects.set(id,ctx.object);
      }
      const object=objects.get(id);
      return {fetch:(request,init)=>object.fetch(typeof request==="string"?new Request(request,init):request)};
    }};
  }
  Object.assign(env,{FPS:namespace(Room),FPS_DIRECTORY:namespace(FpsDirectory),
    FPS_PROFILE:namespace(FpsProfile),ARCADE:namespace(Arena)});
  function fetch(address,options={}) {
    return worker.fetch(new Request(address,{...options,headers:{Origin:url,...options.headers}}),env,{});
  }
  async function post(path,data) {
    const res=await fetch(url+"/v1/fps/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result=await res.json();
    assert.ok(res.ok,JSON.stringify(result));
    return result;
  }
  function socket(network={}) {
    return class Socket {
      readyState=0; bufferedAmount=0; pongs=0;
      constructor(address,protocols) {
        network.line=this; lines.push(this);
        if (network.down) {
          setTimeout(()=>this.end({code:1006}),0);
          return;
        }
        const headers={Upgrade:"websocket"};
        if (protocols) headers["Sec-WebSocket-Protocol"]=protocols.join(", ");
        pending.push(fetch(String(address).replace(/^ws/,"http"),{headers}).then(res=>{
          assert.equal(res.status,101,"upgrade "+new URL(address).pathname);
          const server=this.server=res.webSocket.server;
          server.client=this; this.readyState=1;
          this.onopen?.();
          for (const event of server.queued) this.deliver(event);
          server.queued.length=0;
        }));
      }
      send(bytes) {
        assert.equal(this.readyState,1);
        const data=copy(bytes);
        if (type(data)===wire.MSG_C2S_RESUME) this.resume=wire.decodePacket(data).resumeToken;
        setTimeout(()=>this.server.receive(data),network.up??0);
      }
      deliver(event) {
        network.inspect?.(event.data);
        setTimeout(()=>{
          if (this.readyState!==1) return;
          if (event.code!==undefined) return this.end(event);
          if (type(event.data)===wire.MSG_S2C_PONG) this.pongs++;
          this.onmessage?.(event);
        },Math.max(network.lag??0,(network.holdUntil??0)-time.now()));
      }
      end(event) {this.code=event.code; this.readyState=3; this.onclose?.(event);}
      close(code=1000,reason="") {
        if (this.readyState>=2) return;
        this.readyState=2;
        setTimeout(()=>{this.server.close(code,reason); this.end({code,reason});},0);
      }
      drop() {this.close(1006,"Link lost"); time.advance();}
    };
  }
  replace(t,globalThis,{window,document,WebSocket:socket(),
    WebSocketPair:class {constructor() {this[1]=new ServerSocket(); this[0]={server:this[1]};}},
    Response:class extends Response {
      constructor(body,init) {if (init?.status===101) return init; super(body,init);}
    },
  });
  async function flush() {
    // Let fetch bodies, Web Crypto and upgrade promises finish without advancing game time.
    do {
      time.advance();
      await Promise.all(pending.splice(0));
      await turn();
      time.advance();
    } while (pending.length);
  }
  function resources() {
    return [time.jobs.size,getEventListeners(window,"online").length,
      getEventListeners(document,"visibilitychange").length,lines.filter(s=>s.readyState!==3).length];
  }
  function empty() {
    time.advance();
    assert.deepEqual(resources(),[0,0,0,0],"timers, online, visibility, sockets");
    for (const room of env.FPS.objects.values()) {
      assert.ok(!room.faulty);
      assert.equal(room.clients.size,0);
      assert.equal(room.sessions.size,0);
    }
  }
  return {...time,env,lines,fetch,post,socket,flush,resources,empty,
    room:()=>[...env.FPS.objects.values()].find(r=>r.clients.size)};
}

const profile=name=>({name,look:2,loadout:defaultLoadout()});
const serverOptions=(invite)=>({room:invite.roomId,map:invite.map,mode:invite.mode,rules:invite.rules,
  maxPlayers:invite.maxPlayers,ticket:invite.ticket,voiceMode:"off"});

async function join(h,options,names,networks=[]) {
  const {map,mode,room}=options;
  const create=room.startsWith("bz_") || isBattle(mode)?createDirectorySession:createNetSession;
  const sessions=names.map((name,i)=>{
    const Socket=h.socket(networks[i]);
    const WebSocketImpl=options.squad || options.partySize?dropSocket(options,Socket):Socket;
    return create({url,wire,world:mapWorld(map),profile:profile(name),playerName:name,voiceMode:"off",
      ...options,WebSocketImpl,now:h.now});
  });
  await h.flush();
  h.advance(100);
  await h.flush();
  return Promise.all(sessions);
}

// 120 Hz view simulation. The server itself decides when to tick and publish.
function play(h,sessions,seconds) {
  for (let i=0;i<Math.round(seconds*120);i++) {
    for (const session of sessions) {
      session.step();
      session.match.drain();
    }
    h.advance(1000/120);
  }
}

const teamGame={room:"Wave29",map:"depot",mode:"tdm",rules:{difficulty:"off"}};
for (const battle of [false,true]) test("squad handoff, launch and seating in "+(battle?"Resurgence":"TDM"),async t=>{
  const h=service(t), room="Friends29", members=[
    {name:"Ari",gun:"koi9",look:7,camo:"urban"},
    {name:"Bea",gun:"sunbird",look:4,camo:"desert"},
    {name:"Cal",gun:"tern",look:9,camo:"tiger"},
  ];
  const orders=[[],[],[]], parties=members.map((me,i)=>createParty({
    url:()=>url,self:()=>me,settle:0,onLaunch:order=>orders[i].push(order),
  }));
  for (const party of parties) party.sync({room});
  await h.flush();
  const staging=h.env.FPS.objects.get("party:"+room).party;
  assert.ok(staging instanceof FpsParty);
  assert.deepEqual(parties.map(p=>p.squad.selfId),[1,2,3]);
  Object.assign(members[1],{look:12,gun:"wasp",camo:"cobalt"});
  parties[1].update();
  parties.forEach(p=>p.setReady(true));
  const plan=battle?{map:"froststation",mode:"resurgence",squadSize:3,difficulty:"standard"}:
    {map:"skydeck",mode:"tdm",team:2,squadSize:1,difficulty:"off"};
  parties[0].sync({room,plan});
  h.advance();
  for (const [i,p] of parties.entries()) {
    assert.ok(p.ready && p.squad.count===3);
    assert.deepEqual(p.squad.plan,plan);
    assert.deepEqual(p.squad.members.map(({name,gun,look,camo,ready})=>({name,gun,look,camo,ready})),
      members.filter((_,j)=>j!==i).map(m=>({...m,ready:true})));
  }
  h.lines[0].drop();
  assert.equal(parties[0].state,"reconnecting");
  for (const p of parties.slice(1)) {
    assert.equal(p.squad.hostId,2);
    assert.deepEqual(p.squad.plan,plan);
  }
  assert.ok(parties[1].leads(room));
  h.advance(1000); await h.flush();
  assert.deepEqual(parties.map(p=>p.squad.host),[false,true,false]);
  const {map,mode,team,difficulty,squadSize}=plan;
  const options={map,mode,room,team,rules:{difficulty,squadSize}};
  const [host]=await join(h,{...options,partySize:battle?3:undefined},["Bea"]);
  parties[1].launch(launchOrder(host,options));
  h.advance();
  const expected={room,...plan,...battle && {squad:1}};
  assert.deepEqual(orders,[[expected],[],[expected]]);
  const players=[host,...await join(h,{...orders[0][0],rules:options.rules},["Ari","Cal"])];
  play(h,players,.25);
  assert.equal(new Set(players.map(p=>p.id)).size,3);
  for (const p of players) {
    assert.equal(p.link.welcome.roomCode,room);
    assert.equal(p.link.welcome.team,battle?expected.squad:expected.team);
    for (const q of players) assert.equal(p.match.byId(q.id).team,1);
  }
  for (const p of [...parties,...players]) p.close();
  h.empty();
});

async function managed(h,extra={}) {
  const room=await h.post("servers",{map:"depot",mode:"tdm",maxPlayers:6,botFill:false,
    rules:{difficulty:"off"},voiceMode:"off",visibility:"public",...extra});
  return serverOptions(room);
}
const soloDrop={map:"froststation",mode:"resurgence",rules:{difficulty:"off",squadSize:1},maxPlayers:40};

for (const live of [true,false]) test((live?"120 Hz live":"30 Hz Resurgence")+" repeated drops, outage and fresh join",async t=>{
  const h=service(t,live?LiveRoom:FpsRoom), network={};
  const names=live?["One","Two","Three"]:["One","Two"];
  const options=live?teamGame:await managed(h,soloDrop);
  const sessions=await join(h,options,names,[{},network]);
  const room=h.room(), second=sessions[1], {id,match,telemetry}=second;
  const seat=room.sessions.get(second.link.welcome.resumeToken);
  const self=()=>second.match.byId(id);
  assert.equal(room.clients.size,names.length);
  assert.equal(new Set(sessions.map(p=>p.id)).size,names.length);
  if (!live) {
    play(h,sessions,11);
    assert.ok(room.dropStart>0 && room.ring.squads===2,"past warmup and in the drop");
  }
  const tick=()=>live?room.match.tick:room.serverTick;
  const before=tick();
  // Start with a nonzero scoreboard. A replacement seat cannot pass on defaults.
  Object.assign(live?seat.p:seat,{kills:3,score:375});
  play(h,sessions,1);
  assert.equal(tick()-before,live?120:30);
  assert.deepEqual([self().kills,self().score],[3,375]);
  const team=seat.team, changes=[], losses=[];
  second.onconnection=e=>changes.push(e);
  second.onlost=()=>losses.push(h.now());
  for (const lag of [32,12,42,18,38,10,24,16]) {
    changes.length=0;
    const token=second.link.welcome.resumeToken;
    network.line.drop();
    assert.deepEqual([telemetry.reconnecting,telemetry.reconnectAttempt,telemetry.quality],[true,1,"poor"]);
    assert.ok(seat.away && !seat.socket);
    network.lag=lag;
    h.advance(changes[0].nextRetryMs);
    await h.flush();
    assert.equal(network.line.resume,token);
    h.advance(lag);
    assert.equal(second.ping,0,"new line has no RTT until its first echo");
    assert.deepEqual(changes.map(e=>[e.state,e.attempt]),[["reconnecting",1],["connected",1]]);
    play(h,sessions,.4);
    assert.equal(network.line.pongs,2);
    assert.deepEqual([telemetry.rttMs,telemetry.quality,telemetry.packetLossPct,telemetry.reconnecting],[lag,"excellent",0,false]);
    const welcome=second.link.welcome;
    assert.notEqual(welcome.resumeToken,token);
    assert.ok(!room.sessions.has(token) && room.sessions.get(welcome.resumeToken)===seat);
    assert.ok(!seat.away && seat.socket===network.line.server);
    assert.ok(second.match===match);
    assert.deepEqual([welcome.playerId,welcome.team,second.id,self().score,self().kills],[id,team,id,375,3]);
    assert.equal(room.sessions.size,names.length);
  }
  assert.deepEqual(losses,[]);
  changes.length=0;
  const token=second.link.welcome.resumeToken, count=h.lines.length, start=h.now();
  network.down=true;
  network.line.drop();
  const others=sessions.filter(p=>p!==second);
  play(h,others,19.9);
  assert.equal(h.lines.length-count,MAX_ATTEMPTS);
  assert.deepEqual(changes.map(e=>[e.state,e.attempt]),[
    ...Array.from({length:MAX_ATTEMPTS},(_,i)=>["reconnecting",i+1]),["disconnected",0]]);
  assert.equal(losses.length,1);
  t.diagnostic(`8 successful resumes, ${MAX_ATTEMPTS} failed retries, terminal loss at ${Math.round(losses[0]-start)} ms`);
  assert.ok(second.link.status.connection==="disconnected" && room.reserved() && room.sessions.has(token));
  const n=others.length;
  assert.deepEqual(h.resources(),[2*n+1,n,n,n],"only the server clock and healthy peers remain");
  window.dispatchEvent(new Event("online"));
  document.dispatchEvent(new Event("visibilitychange"));
  play(h,others,1.2);
  assert.equal(h.lines.length,count+MAX_ATTEMPTS,"no revival after terminal failure");
  assert.ok(!room.reserved() && !room.sessions.has(token));
  assert.equal(room.sessions.size,n);
  assert.ok(live?seat.isBot && seat.benched:!room.players.includes(seat));
  if (!live) {
    // With one solo survivor the grace deadline decides the round. Respect
    // the closed drop and return to this same room on the next deployment.
    assert.ok(room.ended && room.rotation);
    play(h,others,BREAK_SECONDS);
    assert.ok(!room.ended);
    await h.flush();
    Object.assign(options,serverOptions(await h.post("servers/join",{roomId:options.room})));
  }
  network.down=false; network.lag=0;
  const [fresh]=await join(h,options,["Two"],[network]);
  assert.equal(network.line.resume,undefined);
  assert.ok(fresh.link.status.connection==="connected" && fresh.link.welcome.resumeToken!==token);
  assert.deepEqual([fresh.match.byId(fresh.id).score,fresh.match.byId(fresh.id).kills],[0,0]);
  assert.equal(room.sessions.size,names.length);
  for (const p of [...others,fresh]) assert.ok(p.link.status.connection==="connected" && p.match.byId(p.id).alive);
  for (const p of [...sessions,fresh]) p.close();
  h.empty();
});

for (const lane of ["live","directory","battle"]) test(lane+" intermission, leader rotation and playable second round",async t=>{
  const live=lane==="live", battle=lane==="battle", h=service(t,live?LiveRoom:FpsRoom);
  const options=live?teamGame:await managed(h,battle?soloDrop:{});
  const sessions=await join(h,options,["Alpha","Bravo","Charlie"]);
  const room=h.room(), [leader,follower]=sessions, rounds=[];
  const initial=sessions.map(p=>p.link.welcome);
  for (const p of sessions) p.onround=()=>rounds.push(p.id);
  play(h,sessions,battle?12:1);
  // Move only the finish condition. The normal tick must award the round,
  // broadcast its result and start the intermission on both protocols.
  if (live) room.match.seconds=room.match.time;
  else if (battle) {
    for (const p of room.players.slice(1)) room.drown(p);
  } else room.terms.seconds=1;
  play(h,sessions,.1);
  assert.ok(room.rotation);
  for (const p of sessions) assert.ok(p.match.finished && p.link.rotation.leader===leader.id);
  const original=leader.link.rotation;
  const next=battle?{map:"coastalmeridian",mode:"br",squadSize:2,difficulty:"off",swap:false}:
    {map:"skydeck",mode:"hardpoint",difficulty:"off",swap:true};
  follower.link.nextMatch(next,true);
  h.advance();
  assert.deepEqual(leader.link.rotation,original,"a follower cannot skip the break");
  leader.link.nextMatch(next,false);
  h.advance();
  for (const p of sessions) assert.deepEqual(p.link.rotation,{...next,now:false,leader:leader.id});
  play(h,sessions,BREAK_SECONDS-.25);
  assert.deepEqual(rounds,[]);
  play(h,sessions,.75);
  assert.deepEqual(rounds,initial.map(w=>w.playerId));
  assert.equal(room.rotation,null);
  assert.equal(room.clients.size,sessions.length);
  for (const [i,p] of sessions.entries()) {
    const w=p.link.welcome, old=initial[i], seat=room.sessions.get(old.resumeToken);
    assert.deepEqual([w.mapId,w.mode,w.playerId,w.team,w.resumeToken],[next.map,next.mode,old.playerId,
      battle?Math.ceil(old.playerId/2):3-old.team,old.resumeToken]);
    assert.ok(p.link.status.connection==="connected" && !p.match.finished && p.match.byId(p.id).alive);
    assert.equal(p.link.rotation,null);
    assert.ok(seat.socket && (live?seat.ack:seat.ackSeq)>0,"commands acknowledged in round two");
  }
  if (!live) {
    await h.flush();
    const invite=await h.post("servers/join",{roomId:options.room});
    assert.deepEqual([invite.map,invite.mode,invite.humanCount,invite.open],[next.map,next.mode,3,true]);
  }
  sessions.forEach(p=>p.close());
  h.empty();
});

// A TCP handshake can beat the 20 s grace deadline while the RESUME packet
// misses it. The room sweeps once a second, independently of that deadline.
for (const offset of [-1,0,5]) test("live RESUME at grace deadline "+offset+" ms",async t=>{
  const h=service(t), net={};
  const [a,b]=await join(h,teamGame,["First","Second"],[{},net]);
  const room=h.room(), old=b.link.welcome.resumeToken, seat=room.sessions.get(old);
  seat.p.score=875;
  const codes=[];
  b.onconnection=event=>codes.push(event);
  // Centre the retry jitter so dial six starts 16.3 s after loss.
  Math.random=()=>.5; // clock(t) restores the original function.
  net.down=true;
  net.line.drop();
  for (let i=1;i<MAX_ATTEMPTS;i++) h.advance(codes.at(-1).nextRetryMs);
  net.down=false;
  h.advance(codes.at(-1).nextRetryMs);
  const remaining=seat.until-h.now();
  assert.ok(remaining>0 && remaining<4500);
  net.up=remaining+offset;
  await h.flush();
  assert.equal(net.line.resume,old);
  const retry=net.line;
  net.up=0;
  h.advance(remaining-2);
  const score=seat.p.score; // The stand-in bot may have scored while the player was away.
  assert.ok(room.sessions.has(old) && seat.away);
  h.advance(2+offset);
  await h.flush();
  h.advance(100);
  if (offset<0) {
    assert.equal(net.line,retry);
    assert.ok(room.sessions.get(b.link.welcome.resumeToken)===seat);
    assert.equal(b.match.byId(b.id).score,score);
  } else {
    assert.equal(retry.code,4001,"the expired resume must close before the fresh ENTER");
    assert.notEqual(net.line,retry);
    assert.equal(b.match.byId(b.id).score,0);
  }
  assert.ok(b.link.ready && !room.sessions.has(old));
  assert.equal(room.sessions.size,2);
  a.close(); b.close(); h.empty();
});

// A small non-rendering DOM for the actual lobby template and its local forms.
// Rows, text, button handlers, form submission and filtering belong to the lobby.
class Element {
  constructor(tag,attrs={}) {
    this.tag=tag; this.attrs=attrs; this.children=[]; this.style={}; this.dataset={};
    this.value=attrs.value??""; this.className=attrs.class??"";
    this.classList={toggle:(name,enabled)=>{
      const classes=new Set(this.className.split(" "));
      if (enabled) classes.add(name); else classes.delete(name);
      this.className=[...classes].join(" ");
    }};
  }
  attachShadow() {return this.shadowRoot=new Element("shadow");}
  append(child) {child.parent=this; this.children.push(child);}
  replaceChildren(...nodes) {this.children=[]; nodes.forEach(n=>this.append(n));}
  remove() {this.parent.children=this.parent.children.filter(c=>c!==this);}
  setAttribute(key,value) {this.attrs[key]=value;}
  set textContent(text) {this.text=text; this.children=[];}
  get textContent() {return this.text??"";}
  get previousElementSibling() {return this.parent.children[this.parent.children.indexOf(this)-1];}
  set innerHTML(html) {
    let node=this;
    this.children=[];
    for (const [,end,tag,raw] of html.matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
      if (end) {node=node.parent; continue;}
      const attrs=Object.fromEntries([...raw.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([,k,v])=>[k,v??""]));
      const child=new Element(tag,attrs);
      node.append(child);
      if (!["input","br","hr"].includes(tag)) node=child;
    }
  }
  matches(selector) {
    if (selector.startsWith("#")) return this.attrs.id===selector.slice(1);
    if (selector.startsWith(".")) return this.className.split(" ").includes(selector.slice(1));
    const [,tag,key,value]=/^(\w*)(?:\[([\w-]+)(?:="?([^"\]]+)"?)?\])?$/.exec(selector);
    if (tag && this.tag!==tag) return false;
    if (key==="open") return this.open;
    return !key || (key in this.attrs && (value===undefined || this.attrs[key]===value));
  }
  querySelectorAll(selector) {
    const [first,...rest]=selector.split(" ");
    const nodes=this.children.flatMap(c=>[...(c.matches(first)?[c]:[]),...c.querySelectorAll(first)]);
    return rest.length?nodes.flatMap(c=>c.querySelectorAll(rest.join(" "))):nodes;
  }
  querySelector(selector) {return this.querySelectorAll(selector)[0]??null;}
  get elements() {
    return Object.fromEntries([...this.querySelectorAll("input"),...this.querySelectorAll("select")].map(c=>[c.attrs.name,c]));
  }
  reportValidity() {return true;}
  showModal() {this.open=true;}
  close() {this.open=false; this.onclose?.();}
  click() {assert.ok(!this.disabled,"enabled button"); this.onclick({preventDefault(){}});}
}

test("server browser discovers live rooms, filters, unlocks, watches and cancels a late answer",async t=>{
  const h=service(t,FpsRoom), clients=[];
  async function populate(region,map,seats,people,extra={}) {
    const options=await managed(h,{map,region,maxPlayers:seats,...extra});
    // A spectator keeps the bot-only room ticking without claiming a seat.
    for (let i=0;i<Math.max(1,people);i++) clients.push(createFpsNetClient({
      ...options,url,playerName:"Player"+i,spectate:!people,now:h.now,
    }));
    await h.flush();
    assert.equal(h.env.FPS.objects.get(options.room).sessions.size,people);
    return options.room;
  }
  const close=await populate("weur","depot",6,1);
  const busier=await populate("weur","skydeck",6,2);
  const far=await populate("apac","neonquay",6,3);
  const full=await populate("enam","testsite",2,2);
  const bots=await populate("me","froststation",4,0,{botFill:true,rules:{difficulty:"standard"}});
  const locked=await populate("eeur","depot",4,1,{visibility:"private",passcode:"night"});
  const rooms=h.env.FPS.objects;
  h.advance(100); await h.flush();
  const probes=[], delays={weur:28,enam:72,me:15,apac:170};
  const root=new Element("main"), joined=[];
  let response, gate;
  document.createElement=tag=>new Element(tag);
  replace(t,globalThis,{requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
  const lobby=createFpsLobby({
    root,url,autoJoin:false,account:{listen(fn){fn(null);return ()=>{};},current:()=>null,signInHref:()=>"#"},
    async fetchImpl(address,options) {
      const path=new URL(address).pathname, res=await h.fetch(address,options);
      if (path.includes("/servers/ping/")) {
        const region=path.split("/").at(-1).split("_")[1];
        probes.push(region);
        await new Promise(done=>setTimeout(done,delays[region]));
      }
      if (path.endsWith("/servers/join")) {
        response.resolve(res.status);
        if (gate) await gate.promise;
      }
      return res;
    },
    onJoin(options) {joined.push(createFpsNetClient({...options,now:h.now}));},
  });
  const ui=root.children[0].shadowRoot, $=q=>ui.querySelector(q);
  const ids=()=>$("#list").children.map(c=>c.dataset.room);
  const count=()=>$("#count").textContent;
  await lobby.sync.ready; await h.flush();
  assert.deepEqual(probes.sort(),Object.keys(delays).sort());
  for (const ms of [15,13,44,98]) {h.advance(ms); await h.flush();}
  assert.deepEqual(ids(),[busier,close,far,bots,full]);
  assert.equal(count(),"5 servers · 8 players");
  assert.equal($("#list").children[3].querySelector("span").textContent,"0 humans + 4 bots / 4");
  assert.ok($("#list").children[4].querySelector("button").disabled);
  assert.ok(!ids().includes(locked));
  $("#hide-full").checked=true; $("#hide-full").onchange();
  assert.deepEqual(ids(),[busier,close,far,bots]);
  assert.equal(count(),"4 servers · 6 players");
  $("#search").value="  NeON   asia  "; $("#search").oninput();
  assert.deepEqual(ids(),[far]);
  assert.equal(count(),"1 server · 3 players");
  $("#search").value=""; $("#search").oninput();

  async function submit(code,expected=200) {
    response=Promise.withResolvers();
    if (code) {
      $("#code").value=code;
      $('#code-form button[type="submit"]').click();
    } else $('#locked button[type="submit"]').click();
    assert.equal(await response.promise,expected);
    await h.flush();
  }
  await submit(close);
  assert.equal(joined[0].welcome.roomCode,close);
  assert.equal(rooms.get(close).sessions.size,2);
  const refresh=lobby.refresh();
  await h.flush(); h.advance(180); await h.flush(); await refresh;
  assert.equal(count(),"4 servers · 7 players");
  await submit(locked,403);
  assert.ok($("#locked").open);
  assert.equal(joined.length,1);
  $("#locked input").value="wrong";
  await submit(null,403);
  assert.equal($("#locked .warning").textContent,"Passcode required");
  $("#locked input").value="night";
  await submit(null);
  assert.equal($("#locked").open,false);
  assert.equal(joined[1].welcome.roomCode,locked);
  assert.equal(rooms.get(locked).sessions.size,2);
  await submit("#watch="+full);
  assert.equal(joined[2].welcome.playerId,0);
  assert.equal(rooms.get(full).clients.size,3);
  assert.equal(rooms.get(full).sessions.size,2);
  const before=h.lines.length;
  gate=Promise.withResolvers();
  await submit(bots);
  assert.ok($("#quick").disabled);
  $("#notice button").click();
  gate.resolve(); await h.flush(); h.advance(200);
  assert.ok(!$("#quick").disabled);
  assert.deepEqual([joined.length,h.lines.length,rooms.get(bots).clients.size,rooms.get(bots).sessions.size],[3,before,1,0]);
  await lobby.destroy();
  for (const client of [...clients,...joined]) client.close();
  h.empty();
});

test("Kusanagi GT at 31 m/s, real 5 Hz interest culling and a 100 ms stall at cover",async t=>{
  const h=service(t,FpsRoom), near={}, far={};
  const options=await managed(h,{map:"neorebirth",maxPlayers:18});
  const [driver,observer]=await join(h,options,["Driver","Distant"],[{},far]);
  const room=h.room(), rider=room.sessions.get(driver.link.welcome.resumeToken);
  const bike=room.vehicles.find(v=>v.style==="bike");
  // Line the run up so the last full-speed tick is just short of a solid wall.
  bike.x+=.5;
  Object.assign(rider,{x:bike.x+1.5,y:bike.y,z:bike.z});
  Object.assign(room.sessions.get(observer.link.welcome.resumeToken),{x:45,y:0,z:36});
  // More than 16 players enables the real partial snapshot path. A spectator
  // gets every rider update and makes an independent near-cadence reference.
  const clients=Array.from({length:15},(_,i)=>createFpsNetClient({...options,url,playerName:"Wing"+i}));
  const ticks=[], all=[], arrivals=[], seen=[];
  const watch=createFpsNetClient({...options,url,spectate:true,WebSocketImpl:h.socket(near),
    onSnapshot:s=>{all.push(s.serverTick); arrivals.push(h.now());}});
  far.inspect=bytes=>{
    if (type(bytes)!==wire.MSG_S2C_SNAPSHOT) return;
    const snap=wire.decodePacket(bytes);
    if (snap.combatants.some(p=>p.id===driver.id)) ticks.push(snap.serverTick);
  };
  await h.flush();
  assert.equal(room.sessions.size,17);
  const cmd={yaw:bike.yaw,pitch:0,moveZ:1,buttons:BTN.sprint,slot:-1,streak:-1};
  const sample=link=>link.sampleRemoteCombatants().find(p=>p.id===driver.id);
  let wall, stalled, peak=0, coast=0, maxLag=0;
  for (let i=0;i<300;i++) {
    driver.step({...cmd,vehicle:+(i===0)});
    observer.step();
    h.advance(1000/120);
    if (i<60) continue; // Boarding and two distant updates before measuring.
    const local=sample(watch), remote=sample(observer.link), hull=observer.match.byId(driver.id).ride;
    assert.equal(bike.seats[0],driver.id);
    assert.equal(hull?.id,bike.id);
    assert.ok(!local.reset && !remote.reset,"no spurious resets on either timeline");
    assert.ok(Math.abs(remote.vx)<33 && Math.abs(local.vx)<33);
    peak=Math.max(peak,bike.speed);
    maxLag=Math.max(maxLag,Math.abs(rider.x-remote.x));
    assert.ok(Math.abs(hull.x-bike.x)<4,"remote hull stays within one stalled interval");
    if (bike.speed>30.99 && !stalled) {
      const distance=wallDistance(room.map,rider.x,rider.y+.8,rider.z,1,0,0);
      if (distance<1.4) {
        wall=rider.x+distance;
        stalled={x:rider.x,tick:room.serverTick};
        // Delay the next frame by 100 ms. Queue its successors in wire order.
        near.holdUntil=far.holdUntil=h.now()+1000/30+100;
      }
    }
    if (stalled) {
      assert.ok(local.x<=wall-.32+.001 && remote.x<=wall-.32+.001);
      if (h.now()<near.holdUntil) {
        assert.equal(all.at(-1),stalled.tick);
        coast=Math.max(coast,local.x-stalled.x);
        seen.push([local.x,local.vx]);
      }
    }
  }
  assert.ok(peak>30.99 && peak<=31);
  assert.ok(stalled && seen.length>=15);
  const index=all.indexOf(stalled.tick);
  assert.equal(Math.round(arrivals[index+1]-arrivals[index]-1000/30),100,"first delayed frame");
  assert.ok(coast>.5 && coast<1.3);
  assert.ok(Math.abs(seen.at(-1)[0]-(wall-.32))<.001 && seen.at(-1)[1]===0,"coast stops at cover");
  assert.ok(ticks.length>=12 && ticks.every((tick,i)=>!i || tick-ticks[i-1]===6));
  assert.ok(all.length>=74 && all.every((tick,i)=>!i || tick-all[i-1]===1));
  assert.ok(maxLag>5 && maxLag<7.5,"distant rider follows one 5 Hz interval behind");
  for (const link of [watch,observer.link]) assert.ok(Math.abs(sample(link).x-rider.x)<.02);
  t.diagnostic(`Distant updates ${ticks.length}, spectator updates ${all.length}, peak lag ${maxLag.toFixed(3)} m, coast ${coast.toFixed(3)} m`);
  for (const p of [driver,observer,watch,...clients]) p.close();
  h.empty();
});

test("a co-op code resolves the host invite and its alarm clears the reservation after hibernation",async t=>{
  const h=service(t), token="a".repeat(32);
  const response=await h.fetch(url+"/v1/race/mosslight/standard/"+token+"?code=create",{headers:{Upgrade:"websocket"}});
  assert.equal(response.status,101);
  const server=response.webSocket.server;
  const {code}=JSON.parse(server.queued[0].data);
  assert.match(code,/^[A-HJKMNP-Z2-9]{6}$/);
  const lookup=()=>h.fetch(url+"/v1/code",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})});
  assert.deepEqual(await (await lookup()).json(),{game:"mosslight",difficulty:"standard",token});
  const {ctx}=h.env.ARCADE.objects.get("code:"+code);
  h.advance(ctx.storage.getAlarm()-h.now());
  await new Arena(ctx,h.env).alarm();
  assert.equal(await ctx.storage.get("invite"),undefined);
  assert.equal((await lookup()).status,404);
  server.close();
  h.empty();
});

test("/v1/party across games, host loss, late arrivals, load barriers and persisted reset",async t=>{
  const h=service(t), links=[], rooms=new Set();
  async function open(code) {
    const abort=new AbortController(), peer={abort};
    peer.link=connectParty({base:url,game:"blockzero",signal:abort.signal,code,embedded:true,
      welcomed:value=>peer.code=value,state:value=>peer.state=value,change:value=>peer.view=value});
    peer.send=(action,data)=>{assert.ok(peer.link.send(action,data)); h.advance();};
    links.push(peer);
    await h.flush();
    return peer;
  }
  const host=await open();
  assert.match(host.code,/^[0-9a-f]{32}$/);
  const arena=h.env.ARCADE.objects.get("party:"+host.code);
  assert.ok(arena instanceof Arena);
  for (let i=0;i<3;i++) await open(host.code);
  const [,next,third,fourth]=links;
  assert.deepEqual(links.map(p=>p.view.you),[1,2,3,4]);
  const check=(game,phase,leader,peers=links)=>{
    for (const {view} of peers) {
      assert.deepEqual([view.game,view.phase,view.host,view.seats.length],[game,phase,leader,4]);
      assert.deepEqual(view.seats,peers[0].view.seats);
      assert.ok(view.seats.every(s=>!("proof" in s)));
    }
  };
  check("blockzero","lobby",1);
  next.send("select",{game:"ironveil"});
  check("blockzero","lobby",1);
  host.send("select",{game:"ironveil"});
  check("ironveil","lobby",1);
  h.lines[0].drop();
  const active=[next,third,fourth];
  check("ironveil","lobby",2,active);
  assert.equal(next.view.seats[0].online,false);
  function launch(game,peers) {
    for (const p of peers) if (p!==next) p.send("ready",{ready:true});
    next.send("launch");
    check(game,"loading",2,peers);
    for (const p of peers) {
      assert.equal(p.view.room,undefined);
      p.send("loaded");
    }
    check(game,"playing",2,peers);
    const code=next.view.room;
    assert.match(code,/^[a-f0-9]{32}$/);
    assert.ok(!rooms.has(code));
    rooms.add(code);
    for (const p of peers) assert.equal(p.view.room,code);
  }
  launch("ironveil",active);
  h.advance(600); await h.flush();
  check("ironveil","playing",2);
  assert.equal(host.view.you,1);
  assert.ok(host.view.seats[0].online && !host.view.seats[0].inRound);
  host.send("loaded");
  assert.equal(host.view.room,undefined,"a returning player waits outside the locked round");
  // A completely new arrival also waits, even when reusing a vacant number.
  fourth.link.leave(); h.advance(); fourth.abort.abort();
  links.pop();
  const late=await open(host.code);
  check("ironveil","playing",2);
  assert.equal(late.view.you,4);
  late.send("loaded");
  assert.equal(late.view.room,undefined);
  assert.equal(late.view.seats.find(s=>s.n===4).inRound,false);
  next.send("select",{game:"blockzero"});
  check("blockzero","lobby",2);
  for (let i=0;i<12;i++) {
    h.advance(2500);
    launch("blockzero",links);
    next.send("back");
    check("blockzero","lobby",2);
    assert.ok(links.every(p=>!p.view.room && p.view.seats.every(s=>!s.inRound && !s.ready && !s.loaded)));
  }
  assert.equal(rooms.size,13);
  for (const p of links) {
    p.link.leave(); h.advance(); p.abort.abort();
    assert.equal(p.state,"left");
  }
  assert.equal(arena.ctx.getWebSockets().length,0);
  const restored=new Arena(arena.ctx,h.env);
  assert.deepEqual(restored.party.p.seats,[]);
  assert.equal(restored.party.p.host,0);
  assert.equal(restored.party.p.phase,"lobby");
  h.advance(86400000);
  await restored.alarm();
  assert.equal(new Arena(arena.ctx,h.env).party.p,undefined);
  h.empty();
});
