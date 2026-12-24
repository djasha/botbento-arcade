import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import * as THREE from "three";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {register} from "node:module";
import {LiveRoom} from "../worker/fps-live.js";
import {FpsParty, PARTY_PATH, PARTY_SIZE, PARTY_SOCKETS, cleanMember, cleanPlan, partyRoom} from "../worker/fps-party.js";
import {RETRIES, createParty, partyUrl} from "../src/games/blockzero/party.js";
import {FORMATION, createPreview, frameSquad} from "../src/games/blockzero/preview.js";
import {createLobby} from "../src/games/blockzero/lobby.js";
import {createLive} from "../src/games/blockzero/live.js";
import {cleanSettings} from "../src/games/blockzero/profile.js";
import {PRIMARIES, cleanBuild, defaultLoadout} from "../src/games/blockzero/weapons.js";
import {LOOKS} from "../src/games/blockzero/operators.js";
import * as art from "../src/games/blockzero/assets.js";

// The entry module names a Cloudflare builtin that Node does not have.
register("data:text/javascript,"+encodeURIComponent(`export const resolve=(name,context,next)=>name==="cloudflare:workers"
  ?{url:"data:text/javascript,export class DurableObject {}",shortCircuit:true}:next(name,context);`));
const {default:arcade,FpsRoom}=await import("../worker/arcade.js");

const origin="https://arcade.botbento.com", root=new URL("../public/blockzero/",import.meta.url);
const later=(ms=0)=>new Promise(done=>setTimeout(done,ms));
function replace(t,values) {
  for (const [name,value] of Object.entries(values)) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
}

// Worker --------------------------------------------------------------------
/** The real worker entry and room class around sockets that live in memory. */
function service(t) {
  let clock=1_000_000;
  const rooms=new Map(), asked=[], Real=globalThis.Response;
  class Socket {
    readyState=1; out=[]; state=null; closed=null; peer=null;
    accept(){}
    send(text) { if (this.readyState!==1) throw Error("Closed"); this.out.push(text); this.peer?.hear(text); }
    close(code=1000,reason="") { if (this.readyState===3) return; this.readyState=3; this.closed={code,reason}; this.peer?.end(code); }
    serializeAttachment(s) { const copy=structuredClone(s); assert.ok(JSON.stringify(copy).length<2048,"fits a hibernation attachment"); this.state=copy; }
    deserializeAttachment() { return structuredClone(this.state); }
    get last() { return JSON.parse(this.out.findLast(s=>s!=="pong")); }
  }
  replace(t,{
    WebSocketPair:class { constructor() { this[0]=new Socket(); this[1]=new Socket(); } },
    Response:class extends Real { constructor(body,init) { if (init?.status===101) return {status:101,webSocket:init.webSocket}; super(body,init); } },
  });
  t.mock.method(Date,"now",()=>clock);
  const reads=[], env={
    READS:{limit:async ({key})=>{reads.push(key);return {success:env.open!==false};}},
    WRITES:{limit:()=>assert.fail("a lobby must not use up match joins")},
    FPS:{idFromName:name=>name,get(name) {
      if (!rooms.has(name)) {
        const sockets=[], ctx={getWebSockets:()=>sockets.filter(s=>s.readyState===1),acceptWebSocket:s=>sockets.push(s)};
        rooms.set(name,{sockets,room:new FpsRoom(ctx,env),ctx});
      }
      return {fetch:async request=>{asked.push(request);return rooms.get(name).room.fetch(request);}};
    }},
  };
  const open=(room,headers={})=>arcade.fetch(new Request("https://api.test"+PARTY_PATH+"?room="+encodeURIComponent(room),{headers:{Origin:origin,Upgrade:"websocket",...headers}}),env,{});
  const at=room=>rooms.get("party:"+room);
  async function enter(room,data) {
    const res=await open(room); assert.equal(res.status,101);
    const socket=at(room).sockets.at(-1), {room:object}=at(room);
    const say=message=>object.webSocketMessage(socket,typeof message==="string"?message:JSON.stringify(message));
    if (data) say({type:"join",...data});
    return {socket,say,leave(code=1001) { socket.readyState=3; object.webSocketClose(socket,code); },fail() { socket.readyState=3; object.webSocketError(socket,Error("reset")); }};
  }
  return {env,open,enter,rooms,asked,reads,at,Socket,pass:ms=>clock+=ms};
}
const people=party=>party.members.map(m=>m.name);

test("party codes: private rooms only, and quick is nobody's lobby",()=>{
  for (const ok of ["AB","friends_1","bz_eu_"+"0a".repeat(16),"x".repeat(64)]) assert.equal(partyRoom(ok),ok);
  for (const bad of ["quick","QUICK","A","","x".repeat(65),"a b","a/b","é1",null,undefined,7,["AB"]]) assert.equal(partyRoom(bad),null,String(bad));
});
test("a member is projected onto the fields friends may see",()=>{
  const build={optic:"holo",secret:"tok_1"};
  const clean=cleanMember({name:"  A very long callsign indeed ",look:99,gun:"m9",build,camo:"nope",ready:"yes",
    id:77,host:true,accountId:"acc_1",token:"tok_1",email:"a@b.c",passcode:"1234",__proto__:{evil:1}});
  assert.deepEqual(Object.keys(clean).sort(),["build","camo","gun","look","name","ready"]);
  assert.ok(Array.from(clean.name).length<=16); assert.equal(clean.look,LOOKS.length-1); assert.equal(clean.look,19);
  assert.equal(clean.gun,"bx14","a pistol is no primary"); assert.equal(clean.camo,"factory"); assert.equal(clean.ready,false);
  assert.deepEqual(clean.build,cleanBuild("bx14",build)); assert.doesNotMatch(JSON.stringify(clean),/tok_1|acc_1|a@b|1234|evil/);
  for (const [look,want] of [[-3,0],[0,0],[6.9,6],[13,13],[14,14],[19,19],[20,19],[NaN,0],[Infinity,0],["5",0],[null,0]]) assert.equal(cleanMember({look}).look,want,String(look));
  for (const gun of PRIMARIES) assert.equal(cleanMember({gun}).gun,gun);
  for (const junk of [null,undefined,3,"x",[]]) assert.equal(cleanMember(junk).name,"Operator");
  assert.equal(Array.from(cleanMember({name:"😀".repeat(30)}).name).length,16,"no emoji is cut in half");
  // A partial update keeps the rest.
  const base=cleanMember({name:"Zed",look:9,gun:"koi9",ready:true});
  assert.deepEqual(cleanMember({look:3},base),{...base,look:3});
  assert.deepEqual(cleanPlan({map:"nowhere",mode:"x",difficulty:"god",squadSize:9}),{map:"testsite",mode:"tdm",difficulty:"standard",squadSize:cleanPlan({}).squadSize});
  assert.equal(cleanPlan({mode:"resurgence",squadSize:3}).squadSize,3);
});
test("the route checks the page, the code, the upgrade and the rate",async t=>{
  const s=service(t);
  assert.equal((await s.open("ALPHA",{Origin:"https://evil.example"})).status,403);
  for (const room of ["quick","Quick","a","a b","x".repeat(65)]) assert.equal((await s.open(room)).status,400,room);
  assert.equal((await arcade.fetch(new Request("https://api.test"+PARTY_PATH+"?room=ALPHA",{headers:{Origin:origin}}),s.env,{})).status,426);
  assert.equal(s.rooms.size,0,"nothing was woken");
  assert.equal((await s.open("ALPHA",{Cookie:"session=secret",Authorization:"Basic x","CF-Connecting-IP":"9.9.9.9"})).status,101);
  assert.deepEqual([...s.rooms.keys()],["party:ALPHA"]); assert.equal(s.reads.at(-1),"9.9.9.9");
  assert.deepEqual([...s.asked[0].headers.keys()],["upgrade"],"who is calling stays outside the room");
  s.env.open=false; assert.equal((await s.open("ALPHA")).status,429);
});
test("two to four friends see each other, live, and a fifth waits",async t=>{
  const s=service(t);
  const a=await s.enter("ALPHA",{name:"Ann",look:2,gun:"bx14",map:"depot",mode:"ffa",token:"tok_1",accountId:"acc_1"});
  assert.deepEqual(a.socket.last,{type:"party",selfId:1,room:"ALPHA",hostId:1,plan:{...cleanPlan({map:"depot",mode:"ffa"})},
    members:[{id:1,name:"Ann",look:2,gun:"bx14",build:cleanBuild("bx14"),camo:"factory",ready:false,host:true}]});
  const b=await s.enter("ALPHA",{name:"Ben",look:6,gun:"koi9",map:"frost",resume:"b".repeat(32)});
  const c=await s.enter("ALPHA",{name:"Cat",look:9}), d=await s.enter("ALPHA",{name:"Dan",look:13});
  for (const [i,p] of [a,b,c,d].entries()) {
    assert.equal(p.socket.last.selfId,i+1); assert.equal(p.socket.last.hostId,1);
    assert.deepEqual(people(p.socket.last),["Ann","Ben","Cat","Dan"]); assert.equal(p.socket.last.plan.map,"depot","the host's plan stands");
  }
  // Any change reaches all four at once.
  b.say({type:"update",look:8,gun:"bx14",camo:"factory",ready:true,name:"Benny",email:"a@b.c"});
  for (const p of [a,b,c,d]) {
    const ben=p.socket.last.members[1];
    assert.deepEqual([ben.look,ben.gun,ben.ready,ben.name,ben.host],[8,"bx14",true,"Benny",false]);
  }
  const other=await s.enter("BRAVO",{name:"Zoe"}); assert.deepEqual(people(other.socket.last),["Zoe"],"another code, another lobby");
  // Eight sockets, four places.
  const e=await s.enter("ALPHA",{name:"Eve"});
  assert.equal(e.socket.last.members.length,PARTY_SIZE); assert.ok(!people(e.socket.last).includes("Eve"));
  for (let i=6;i<=PARTY_SOCKETS;i++) await s.enter("ALPHA",{name:"P"+i});
  const before=s.at("ALPHA").sockets.length; assert.equal((await s.open("ALPHA")).status,101);
  assert.equal(s.at("ALPHA").sockets.length,before,"the ninth is told it is full");
  d.leave(); assert.deepEqual(people(a.socket.last),["Ann","Benny","Cat","Eve"],"and the next in line takes the free place");
  const wire=[a,b,c,e].flatMap(p=>p.socket.out).join("");
  assert.doesNotMatch(wire,/tok_1|acc_1|a@b|resume|bbbbbbbb/);
});
test("only the host plans and launches, and hosting passes on",async t=>{
  const s=service(t);
  const a=await s.enter("ALPHA",{name:"Ann"}), b=await s.enter("ALPHA",{name:"Ben"}), c=await s.enter("ALPHA",{name:"Cat"});
  const count=c.socket.out.length;
  b.say({type:"plan",map:"depot"}); b.say({type:"launch",room:"ALPHA"}); assert.equal(c.socket.out.length,count,"a guest is not obeyed");
  a.say({type:"plan",map:"depot",mode:"resurgence",difficulty:"expert",squadSize:3});
  const plan={map:"depot",mode:"resurgence",difficulty:"expert",squadSize:3};
  for (const p of [a,b,c]) assert.deepEqual(p.socket.last.plan,plan);
  a.say({type:"plan",...plan}); assert.equal(c.socket.out.length,count+1,"no news, no message");
  a.say({type:"launch",room:"ALPHA",...plan,token:"tok_1"});
  for (const p of [b,c]) assert.deepEqual(p.socket.last,{type:"launch",room:"ALPHA",...plan,by:1});
  assert.equal(a.socket.last.type,"party","the host is on the way already");
  // The host drops: everybody hears it at once, the next one leads, the plan stays.
  a.leave();
  for (const p of [b,c]) { assert.equal(p.socket.last.hostId,2); assert.deepEqual(p.socket.last.plan,plan); assert.deepEqual(p.socket.last.members.map(m=>m.host),[true,false]); }
  b.say({type:"launch",room:"not a room!"}); assert.equal(c.socket.last.room,"ALPHA"); assert.equal(c.socket.last.by,2);
  b.fail(); assert.equal(c.socket.last.hostId,3); assert.deepEqual(people(c.socket.last),["Cat"]);
  c.leave(); assert.equal(s.at("ALPHA").ctx.getWebSockets().length,0);
});
test("a dropped line takes its place back, silent ones are cleared, floods are cut",async t=>{
  const s=service(t), resume="a".repeat(32), timers=t.mock.method(globalThis,"setInterval"), waits=t.mock.method(globalThis,"setTimeout");
  const a=await s.enter("ALPHA",{name:"Ann",resume}), b=await s.enter("ALPHA",{name:"Ben"});
  const again=await s.enter("ALPHA",{name:"Ann",resume});
  assert.equal(a.socket.closed.code,4002); s.at("ALPHA").room.webSocketClose(a.socket,4002);
  assert.deepEqual(b.socket.last.members.map(m=>m.id),[1,2]); assert.equal(b.socket.last.hostId,1,"still the host");
  b.say("ping"); assert.equal(b.socket.out.at(-1),"pong");
  // Ann's line dies without a goodbye. Ben keeps pinging, and the next event clears it.
  for (let i=0;i<7;i++) { s.pass(30000); b.say("ping"); }
  b.say({type:"update",ready:true}); assert.equal(again.socket.closed.code,4009);
  assert.deepEqual(people(b.socket.last),["Ben"]); assert.equal(b.socket.last.hostId,2);
  for (const bad of ["{","[]","null","7","x".repeat(3000)]) { const p=await s.enter("ALPHA",{name:"Bad"}); p.say(bad); assert.equal(p.socket.closed.code,4000); assert.deepEqual(people(b.socket.last),["Ben"]); }
  const flood=await s.enter("ALPHA",{name:"Flood"}); for (let i=0;i<60 && !flood.socket.closed;i++) flood.say({type:"update",look:i%LOOKS.length});
  assert.equal(flood.socket.closed.code,4008); assert.deepEqual(people(b.socket.last),["Ben"]);
  // After hibernation a new object reads everything back from the sockets.
  const woken=new FpsParty(s.at("ALPHA").ctx); woken.receive(b.socket,JSON.stringify({type:"update",name:"Benny"}));
  assert.deepEqual(b.socket.last.members.map(m=>[m.name,m.ready]),[["Benny",true]]);
  assert.equal(timers.mock.callCount()+waits.mock.callCount(),0,"an idle lobby runs no timer");
});
test("a party never disturbs a match of the same class",async t=>{
  const s=service(t), {room}=(await s.enter("ALPHA",{name:"Ann"}),s.at("ALPHA"));
  assert.equal(room.world??null,null); assert.ok(room.party instanceof FpsParty);
  const plain=new LiveRoom({map:"testsite",mode:"tdm",botFill:false}); assert.equal(plain.ctx,undefined); assert.ok(plain.world);
});

// Client --------------------------------------------------------------------
/** Clients whose WebSocket is the worker above. Timers run only when told to. */
function clients(t) {
  const s=service(t), lines=[]; let id=0;
  class Line {
    constructor(url) {
      this.url=url; lines.push(this); const room=new URL(url).searchParams.get("room");
      if (s.offline) { queueMicrotask(()=>this.onclose?.({code:1006})); return; }
      void s.open(room).then(res=>{
        this.object=s.at(room).room; this.far=res.webSocket===undefined?null:s.at(room).sockets.at(-1); this.far.peer=this;
        this.onopen?.();
      });
    }
    send(text) { this.object.webSocketMessage(this.far,text); }
    hear(text) { this.onmessage?.({data:text}); }
    end(code) { this.onclose?.({code}); }
    close() { if (!this.cut && this.far?.readyState===1) { this.far.peer=null; this.far.readyState=3; this.object.webSocketClose(this.far,1000); } }
    /** The connection breaks and the server has not noticed. */
    drop() { this.cut=true; this.onclose?.({code:1006}); }
  }
  const pending=new Map(), timers={
    setTimeout(fn,ms){pending.set(++id,{fn,ms});return id;},clearTimeout:n=>pending.delete(n),
    setInterval(fn,ms){pending.set(++id,{fn,ms,every:true});return id;},clearInterval:n=>pending.delete(n)};
  async function run(ms) { for (const [n,job] of [...pending]) if (job.ms===ms) { if (!job.every) pending.delete(n); job.fn(); } await later(2); }
  function player(name,extra={}) {
    const me={name,look:0,gun:"bx14",build:cleanBuild("bx14"),camo:"factory",...extra}, seen=[], orders=[];
    const party=createParty({url:()=>s.url===undefined?"https://api.test":s.url,self:()=>me,onChange:q=>seen.push(q),onLaunch:o=>orders.push(o),WebSocketImpl:Line,timers});
    return {me,party,seen,orders,async go(room,plan={map:"testsite",mode:"tdm",difficulty:"standard"}) { party.sync({room,plan}); await run(600); }};
  }
  return {s,lines,pending,run,player,Line};
}
test("the controller joins by code, mirrors friends and tells them every change",async t=>{
  const k=clients(t), a=k.player("Ann"), b=k.player("Ben",{look:7});
  assert.equal(partyUrl("https://api.test","A_1"),"wss://api.test/v1/fps/party?room=A_1");
  a.party.sync({room:"A"}); a.party.sync({room:"quick"}); a.party.sync(null); assert.equal(k.pending.size,0,"no code, no line");
  // Only the finished code is dialled.
  for (const room of ["AL","ALP","ALPH"]) a.party.sync({room,plan:{}});
  await a.go("ALPHA"); assert.equal(k.lines.length,1); assert.ok(a.party.connected);
  assert.deepEqual([a.party.squad.count,a.party.squad.host,a.party.squad.members],[1,true,[]]);
  await b.go("ALPHA",{map:"depot",mode:"ffa",difficulty:"expert"});
  assert.equal(a.party.squad.count,2); assert.equal(a.party.squad.members[0].name,"Ben"); assert.equal(a.party.squad.members[0].look,7);
  assert.deepEqual(b.party.squad.members.map(m=>[m.name,m.host]),[["Ann",true]]); assert.equal(b.party.squad.host,false);
  assert.equal(b.party.squad.plan.map,"testsite","a guest's own choice does not travel");
  Object.assign(b.me,{look:9,gun:"koi9",build:cleanBuild("koi9"),name:"Benny"}); b.party.update();
  assert.deepEqual((({name,look,gun})=>({name,look,gun}))(a.party.squad.members[0]),{name:"Benny",look:9,gun:"koi9"});
  const count=k.s.at("ALPHA").sockets[0].out.length; b.party.update(); b.party.sync({room:"ALPHA",plan:{}});
  assert.equal(k.s.at("ALPHA").sockets[0].out.length,count,"nothing new, nothing sent");
  b.party.setReady(true); assert.equal(a.party.squad.members[0].ready,true); assert.equal(b.party.squad.ready,true);
  a.party.sync({room:"ALPHA",plan:{map:"depot",mode:"resurgence",difficulty:"hardened",squadSize:2}});
  assert.deepEqual(b.party.squad.plan,{map:"depot",mode:"resurgence",difficulty:"hardened",squadSize:2});
  // Launch.
  assert.ok(a.party.leads("ALPHA") && !a.party.leads("BRAVO") && !b.party.leads("ALPHA"));
  b.party.launch({map:"depot"}); assert.equal(a.orders.length,0);
  a.party.launch({map:"depot",mode:"resurgence",difficulty:"hardened",squadSize:2});
  assert.deepEqual(b.orders,[{room:"ALPHA",map:"depot",mode:"resurgence",difficulty:"hardened",squadSize:2}]); assert.equal(a.orders.length,0);
  // Local play, a match or a cleared code: gone at once, for friends too.
  b.party.sync(null); assert.equal(b.party.squad,null); assert.equal(b.party.ready,false); assert.equal(a.party.squad.count,1);
  await b.go("ALPHA"); assert.equal(a.party.squad.count,2,"and back after the match");
  a.party.close(); b.party.close(); assert.equal(k.pending.size,0,"no timer survives");
});
test("a lost line comes back to the same place; a hopeless one is given up",async t=>{
  const k=clients(t), a=k.player("Ann"), b=k.player("Ben"); await a.go("ALPHA"); await b.go("ALPHA");
  const far=k.lines[0].far; k.lines[0].drop(); assert.equal(a.party.squad,null);
  await k.run(RETRIES[0]); assert.ok(a.party.squad.host,"still the host"); assert.equal(b.party.squad.count,2,"and no double"); assert.equal(far.readyState,3);
  // A line that went quiet is noticed by the heartbeat.
  b.party.close(); k.s.pass(80000); await k.run(30000); assert.equal(a.party.connected,false); await k.run(RETRIES[0]); assert.ok(a.party.connected);
  k.s.offline=true; k.lines.at(-1).drop(); const from=k.lines.length;
  for (let i=0;i<20;i++) for (const ms of new Set(RETRIES)) await k.run(ms);
  assert.ok(k.lines.length-from<=2*RETRIES.length+1); assert.equal(a.party.squad,null);
  k.s.offline=false; k.s.url=null; const none=k.player("Solo"), n=k.lines.length; await none.go("ALPHA"); assert.equal(k.lines.length,n,"an offline copy never dials");
  a.party.close(); none.party.close(); assert.equal(k.pending.size,0);
});

// Preview -------------------------------------------------------------------
function streaming(t) {
  const asked=[], real=globalThis.fetch;
  const paint=new Proxy({},{get:(_,key)=>key==="getImageData" || key==="createImageData"?(x,y,w=x,h=y)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}):key==="measureText"?()=>({width:10}):()=>paint,set:()=>true});
  replace(t,{__ART_VERSION__:"test",window:globalThis,self:globalThis,ProgressEvent:class {},matchMedia:()=>({matches:false}),
    requestAnimationFrame:done=>setTimeout(done,1),createImageBitmap:async()=>({width:4,height:4,close(){}}),
    addEventListener(){},removeEventListener(){},
    document:{baseURI:"https://arcade.test/",querySelector:()=>null,createElement:()=>({width:4,height:4,style:{},getContext:()=>paint}),createElementNS(){
      const on={};
      return {width:4,height:4,addEventListener(type,fn){on[type]=fn;},removeEventListener(){},set src(url){queueMicrotask(()=>on.load?.call(this));}};
    }},
    Worker:class { postMessage({id,args:[count,size,source,mode,filter]}) { MeshoptDecoder.ready.then(()=>{
      const bytes=new Uint8Array(count*size); MeshoptDecoder.decodeGltfBuffer(bytes,count,size,new Uint8Array(source),mode,filter); this.onmessage({data:{id,bytes}});
    }); } },
    fetch:async input=>{
      const url=new URL(input.url??input); if (url.protocol==="blob:") return real(input);
      const path=url.pathname.replace("/blockzero/",""); asked.push(path);
      try { return new Response(await readFile(new URL(path,root))); } catch { return new Response(null,{status:404}); }
    }});
  return asked;
}
const box=(left,top,right,bottom)=>({left,top,right,bottom,width:right-left,height:bottom-top});
const screen=box(0,0,1280,720), champion=box(30,70,850,700), areas=[box(330,70,842,650),box(12,420,842,650)];
const friend=(id,look,extra)=>({id,name:"F"+id,look,gun:"bx14",build:cleanBuild("bx14"),camo:"factory",ready:false,host:false,...extra});
const hero=(squad,extra)=>({look:2,gun:"bx14",build:cleanBuild("bx14"),camo:"factory",hero:champion,rect:screen,...(squad && {squad,stages:areas}),...extra});
const theatre=()=>({map:{environment:null},post:{overlay:null},renderer:null});
const mount=(pack,extra)=>createPreview({theatre:theatre(),pack,canvas:{getBoundingClientRect:()=>screen},...extra});
const run=(preview,frames=240)=>{ for (let i=0;i<frames;i++) preview.update(1/60); };
const bones=(ops,row)=>{
  const shader={uniforms:{},vertexShader:"",fragmentShader:""}; ops.mesh.material.userData.after(shader);
  const {data,width}=shader.uniforms.uBones.value.image; return {bones:Array.from(data.slice(row*width*4,row*width*4+64)),look:data[row*width*4+(width-2)*4+3]};
};

test("the shot holds everybody inside the free part of the menu",()=>{
  const views=[[{width:1280,height:720},areas],[{width:1920,height:1080},[box(480,90,1240,990)]],[{width:390,height:300},[box(130,40,382,250),box(8,150,382,250)]],[{width:844,height:220},[box(250,0,560,200)]]];
  for (const [view,stages] of views) {
    let last=0;
    for (let n=1;n<=3;n++) {
      const shot=frameSquad(n,stages,view); for (const v of Object.values(shot)) assert.ok(Number.isFinite(v));
      assert.ok(shot.distance>=last,"more friends, wider shot"); last=shot.distance;
      const scale=view.height/2/Math.tan(12*Math.PI/180);
      const inside=stages.some(s=>[{x:0,z:0},...FORMATION.slice(0,n)].every(({x,z})=>[-.36,.36].every(w=>{
        const px=shot.x+(x+w)*scale/(shot.distance-z); return px>=s.left-1 && px<=s.right+1; })));
      assert.ok(inside || shot.distance>=17,view.width+" with "+n);
    }
  }
  assert.equal(frameSquad(2,[],{width:100,height:100}),null); assert.equal(frameSquad(2,[box(5,5,5,5)],{width:100,height:100}),null);
});
test("friends stand beside the player in their own looks, guns and poses",async t=>{
  const asked=streaming(t);
  await art.prepareHero({primary:"bx14",secondary:"m9"},2); const pack=art.assets();
  const preview=mount(pack), start=preview.scene.children.length;
  // Solo: no crowd, and the camera of old.
  preview.show(hero()); run(preview,2); const solo=preview.camera.position.clone(), lens=preview.camera.projectionMatrix.clone();
  assert.equal(preview.squad,null); assert.deepEqual(preview.anchors,[]); const alone=preview.scene.children.length;
  const seen=[], onAnchors=a=>seen.push(a), team=[friend(4,9,{gun:"koi9",build:cleanBuild("koi9")}),friend(5,6),friend(7,19,{camo:"gold"})];
  preview.show(hero(team.slice(0,1),{onAnchors})); run(preview,1);
  assert.ok(preview.squad); assert.ok(preview.camera.position.z-solo.z<.5,"the camera eases out"); const ops=preview.squad;
  assert.equal(ops.portrait?.uPortrait?.value??null,null,"the player's 2K portrait stays on the player");
  for (let n=1;n<=3;n++) {
    preview.show(hero(team.slice(0,n),{onAnchors})); run(preview);
    assert.equal(preview.anchors.length,n); assert.deepEqual(preview.anchors.map(a=>a.id),team.slice(0,n).map(f=>f.id));
    for (const a of preview.anchors) {
      for (const v of [a.x,a.y,a.u,a.v]) assert.ok(Number.isFinite(v)); assert.ok(a.visible);
      assert.ok(a.x>champion.left && a.x<champion.right && a.y>champion.top && a.y<champion.bottom,JSON.stringify(a));
    }
  }
  assert.ok(preview.camera.position.z>solo.z+1,"wide enough for four");
  const [one,two,three]=preview.anchors; assert.ok(three.x<one.x && one.x<two.x,"left, right, far left");
  assert.equal(ops.mesh.instanceCount,0,"no substitute faces while all three families stream");
  // The street, cyber, vanguard, rifle and finish files came by themselves, each once.
  for (let i=0;i<400 && !(pack.street && pack.cyber && pack.vanguard && pack.koi9 && pack.skins);i++) await later(10);
  await later(20); run(preview,30);
  for (const file of ["weapons/street.glb","weapons/cyber.glb","weapons/vanguard.glb","weapons/koi9.glb"]) assert.equal(asked.filter(f=>f===file).length,1,file);
  const crowd=preview.squad, rows=[0,1,2].map(i=>bones(crowd,i));
  assert.deepEqual(rows.map(r=>r.look),[9,6,19]); assert.equal(new Set(rows.map(r=>r.bones.map(v=>v.toFixed(4)).join())).size,3,"nobody mirrors anybody");
  for (const r of rows) assert.ok(r.bones.every(Number.isFinite));
  // Each holds the full gun with its finish, exactly where the light one was.
  const guns=preview.scene.children.filter(o=>o.visible && o.matrixAutoUpdate===false && o!==crowd.group);
  assert.equal(guns.length,3); for (const [i,g] of guns.entries()) assert.ok(new THREE.Vector3().setFromMatrixPosition(g.matrix).distanceTo(new THREE.Vector3(FORMATION[i].x,0,FORMATION[i].z))<1.1,"gun "+i);
  assert.notEqual(preview.scene.children.filter(o=>o.children?.length).length,0);
  // Breathing goes on out of step.
  const before=[0,1,2].map(i=>bones(crowd,i).bones); run(preview,40);
  assert.ok([0,1,2].every(i=>bones(crowd,i).bones.some((v,n)=>Math.abs(v-before[i][n])>1e-4)));
  // Gear and Face go to the player alone, and Full brings the squad back.
  preview.frame(.53); run(preview); assert.ok(preview.anchors.every(a=>!a.visible)); preview.frame(1.64); run(preview); assert.ok(preview.anchors.every(a=>a.visible));
  // The Gunsmith and the roster show no friends.
  preview.show({weapon:"bx14",build:cleanBuild("bx14"),camo:"factory",rect:screen}); run(preview,2); assert.equal(preview.squad.group.visible,false);
  preview.show(hero(team,{onAnchors})); run(preview); assert.equal(preview.squad.group.visible,true);
  // Alone again: the crowd is gone and the shot is the old one to the last digit.
  preview.show(hero()); assert.equal(preview.squad,null); run(preview,400); assert.deepEqual(preview.anchors,[]);
  assert.equal(preview.scene.children.length,alone);
  assert.ok(preview.camera.position.distanceTo(solo)<1e-9);
  assert.ok(preview.camera.projectionMatrix.elements.every((v,i)=>Math.abs(v-lens.elements[i])<1e-9));
  assert.equal(new Set(seen.flat().map(a=>a.id)).size,3);
  preview.show(hero(team)); run(preview,5); preview.dispose(); assert.equal(preview.squad,null); assert.ok(preview.scene.children.length<=start+1);
});
test("reduced motion cuts to the wide shot and holds still",async t=>{
  streaming(t); const preview=mount(art.assets(),{motion:false});
  preview.show(hero([friend(2,3)])); run(preview,1); const z=preview.camera.position.z; run(preview,240); const pose=bones(preview.squad,0).bones;
  run(preview,30); assert.equal(preview.camera.position.z,z); assert.ok(bones(preview.squad,0).bones.every((v,i)=>Math.abs(v-pose[i])<1e-5)); preview.dispose();
});

// Lobby ---------------------------------------------------------------------
// Just enough of a document to press buttons in: elements, simple selectors, innerHTML.
const empty=new Set(["img","input","br","path","use","circle","rect","source"]);
function page(t,rects=()=>null) {
  class Node extends EventTarget {
    constructor(tag) { super(); this.tag=tag; this.attrs={}; this.children=[]; this.parentElement=null; this.text=""; this.style={}; this.hidden=false; this.value="";
      const self=this; this.dataset=new Proxy({},{get:(_,k)=>self.attrs["data-"+k.replace(/[A-Z]/g,c=>"-"+c.toLowerCase())],set:(_,k,v)=>{self.attrs["data-"+k.replace(/[A-Z]/g,c=>"-"+c.toLowerCase())]=String(v);return true;},has:(_,k)=>"data-"+k in self.attrs}); }
    get className() { return this.attrs.class??""; } set className(v) { this.attrs.class=v; }
    get classList() { const list=()=>this.className.split(/\s+/).filter(Boolean); return {contains:c=>list().includes(c),add:c=>{this.className=[...new Set([...list(),c])].join(" ");},remove:c=>{this.className=list().filter(x=>x!==c).join(" ");},toggle:(c,on=!list().includes(c))=>on?this.classList.add(c):this.classList.remove(c)}; }
    get ownerDocument() { return document; } get textContent() { return this.text+this.children.map(c=>c.textContent).join(""); }
    set textContent(v) { this.children=[]; this.text=v; }
    append(...n) { for (const c of n) { c.parentElement=this; this.children.push(c); } } remove() { const p=this.parentElement; if (p) p.children=p.children.filter(c=>c!==this); this.parentElement=null; }
    replaceChildren() { this.children=[]; this.text=""; }
    set innerHTML(html) { this.html=html; this.replaceChildren(); this.insertAdjacentHTML("beforeend",html); } get innerHTML() { return this.html; }
    insertAdjacentHTML(_,html) {
      let at=this;
      for (const [,close,tag,attrs,text] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g)) {
        if (text!==undefined) { const n=new Node("#text"); n.text=text; at.append(n); continue; }
        if (close) { let p=at; while (p!==this && p.tag!==tag) p=p.parentElement; if (p!==this) at=p.parentElement; continue; }
        const n=new Node(tag); for (const [,k,a,b,c] of attrs.matchAll(/([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) n.attrs[k]=a??b??c??"";
        n.value=n.attrs.value??""; at.append(n); if (!empty.has(tag) && !attrs.trimEnd().endsWith("/")) at=n;
      }
    }
    one(sel) {
      const m=/^([\w#-]*)((?:\.[\w-]+|\[[^\]]+\]|:not\([^)]*\)|:[\w-]+)*)$/.exec(sel); if (!m) return false;
      if (m[1] && m[1]!==this.tag) return false;
      return (m[2].match(/\.[\w-]+|\[[^\]]+\]|:not\([^)]*\)|:[\w-]+/g)??[]).every(p=>{
        if (p[0]===".") return this.classList.contains(p.slice(1)); if (p.startsWith(":not(")) return !this.one(p.slice(5,-1)); if (p===":disabled") return "disabled" in this.attrs;
        if (p[0]==="[") { const [,k,v]=/^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(p)??[]; return k in this.attrs && (v===undefined || this.attrs[k]===v); } return false; });
    }
    matches(query) { return query.split(",").some(s=>{ const parts=s.trim().split(/\s+/); let n=this; if (!n.one(parts.pop())) return false; while (parts.length) { do n=n.parentElement; while (n && !n.one(parts.at(-1))); if (!n) return false; parts.pop(); } return true; }); }
    closest(q) { let n=this; while (n && !n.matches(q)) n=n.parentElement; return n; }
    querySelectorAll(q) { return this.children.flatMap(c=>[...(c.matches(q)?[c]:[]),...c.querySelectorAll(q)]); } querySelector(q) { return this.querySelectorAll(q)[0]??null; }
    getBoundingClientRect() { return rects(this)??box(0,0,0,0); } get clientWidth() { return this.getBoundingClientRect().width; } get clientHeight() { return this.getBoundingClientRect().height; }
    get offsetWidth() { return 90; } get offsetLeft() { return 0; }
    focus() { document.activeElement=this; } setSelectionRange(a,b) { this.selectionStart=a; this.selectionEnd=b; } scrollIntoView() {} setAttribute(k,v) { this.attrs[k]=v; } removeAttribute(k) { delete this.attrs[k]; } getContext() { return null; }
  }
  const document=new Node("html"); document.head=new Node("head"); document.body=new Node("body"); document.append(document.head,document.body);
  document.createElement=tag=>new Node(tag); document.activeElement=null; document.baseURI=origin+"/"; document.exitPointerLock=()=>{};
  Object.defineProperty(document,"ownerDocument",{value:document}); const win=new EventTarget();
  replace(t,{document,window:win,location:new URL(origin+"/blockzero.html"),ResizeObserver:class { observe(){} disconnect(){} },requestAnimationFrame:()=>1,cancelAnimationFrame(){},
    matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener(){},removeEventListener(){}});
  return {document,root:document.body};
}
const person=(name="Player")=>({name,look:0,settings:cleanSettings(),xp:0,stats:{},loadout:defaultLoadout()});
const maps=[{id:"testsite",name:"Test Site"},{id:"depot",name:"Depot"}];
const seated=(members,extra={})=>({selfId:1,hostId:1,host:true,ready:false,plan:cleanPlan({}),count:members.length+1,members,...extra});
const layout={".champion":champion,".setup":box(850,70,1250,700),".brand":box(30,70,320,410),lobby:screen};
const rectOf=n=>n.classList.contains("lobby")?layout.lobby:layout["."+n.className.split(" ")[0]]??null;
function menu(t,on={}) {
  const {document,root}=page(t,rectOf), log={party:[],preview:[],online:[],ready:[]};
  const lobby=createLobby(root,{profile:person("Ann"),maps,looks:LOOKS,label:()=>({text:"E"}),on:{change(){},party:p=>log.party.push(p),preview:p=>log.preview.push(p),online:o=>log.online.push(o),ready:v=>log.ready.push(v),...on}});
  const press=action=>{ const b=lobby.el.querySelector(`[data-do="${action}"]`); assert.ok(b,action); assert.ok(!("disabled" in b.attrs),action+" is enabled"); lobby.el.onclick({target:b}); };
  return {document,lobby,log,press,el:lobby.el};
}
test("the lobby shows the squad, its Ready lights and the host",t=>{
  const {document,lobby,log,press,el}=menu(t); lobby.open("home");
  assert.equal(log.party.at(-1),null,"local play meets nobody");
  press("queue:online"); const plain=el.innerHTML; assert.equal(log.party.at(-1).room,"");
  assert.doesNotMatch(plain,/squad-|squadded|READY/); assert.equal(document.head.querySelector("style[data-bz-party]"),null); assert.equal(log.preview.at(-1).squad,undefined);
  // Alone in a private room the screen is the same, letter by letter.
  lobby.update({party:seated([])}); assert.equal(el.innerHTML,plain); assert.equal(el.querySelector(".squad-bar"),null);
  const ben=friend(2,5,{name:"<b>Ben",ready:true}), cat=friend(3,9,{name:"Cat"});
  lobby.update({party:seated([ben,cat])});
  assert.equal(document.head.querySelectorAll("style[data-bz-party]").length,1); assert.match(el.querySelector(".squad-bar strong").textContent,/^SQUAD 3\/4/);
  const tags=el.querySelectorAll(".squad-tag"); assert.equal(tags.length,2);
  assert.match(tags[0].textContent,/&lt;b&gt;Ben/); assert.match(tags[0].textContent,new RegExp(LOOKS[5].name.toUpperCase())); assert.ok(tags[0].querySelector(".lit")); assert.ok(!tags[1].querySelector(".lit") && !tags[1].querySelector(".crown"));
  // Anchors of the preview place them.
  const shown=log.preview.at(-1); assert.deepEqual(shown.squad.map(f=>f.id),[2,3]); assert.ok(shown.stages.length);
  shown.onAnchors([{id:2,x:420,y:200,u:.4756,v:.2,visible:true},{id:3,x:840,y:210,u:.98,v:.22,visible:false}]);
  assert.ok(tags.every(n=>n.classList.contains("placed"))); assert.ok(tags[1].classList.contains("away") && !tags[0].classList.contains("away"));
  for (const n of tags) { const x=champion.left+parseFloat(n.style.left)/100*champion.width; assert.ok(x-45>=0 && x+45<=850.1,"no plate leaves the free area"); assert.ok(Number.isFinite(parseFloat(n.style.top))); }
  // Ready.
  assert.equal(el.querySelector("[data-do=ready]").textContent,"NOT READY"); press("ready"); assert.deepEqual(log.ready,[true]);
  lobby.update({party:seated([ben,cat],{ready:true})}); assert.equal(el.querySelector("[data-do=ready]").textContent,"READY"); assert.equal(el.querySelector("[data-do=ready]").attrs["aria-pressed"],"true"); press("ready"); assert.deepEqual(log.ready,[true,false]);
  lobby.update({party:null}); assert.equal(el.querySelector(".squad-bar"),null); assert.equal(el.querySelector(".squadded"),null); assert.equal(log.preview.at(-1).squad,undefined);
  lobby.dispose(); assert.equal(log.party.at(-1),null);
});
test("a guest follows the host's match, keeps typing, and gets the own setup back",t=>{
  const {document,lobby,log,press,el}=menu(t); lobby.update({queue:"online",room:"ALPHA"}); lobby.open("home");
  assert.equal(log.party.at(-1).room,"ALPHA"); const field=el.querySelector('[data-field="name"]'); field.value="An"; field.selectionStart=1; field.selectionEnd=2; field.focus();
  const ann=friend(1,2,{name:"Ann",host:true});
  lobby.update({party:seated([ann],{selfId:2,host:false,plan:cleanPlan({map:"depot",mode:"resurgence",difficulty:"expert",squadSize:3})})});
  const again=el.querySelector('[data-field="name"]'); assert.notEqual(again,field); assert.equal(document.activeElement,again); assert.deepEqual([again.value,again.selectionStart,again.selectionEnd],["An",1,2]);
  for (const key of ["map","mode","squadSize","difficulty"]) assert.ok("disabled" in el.querySelector(`[data-do="cycle:${key}"]`).attrs,key); assert.ok("disabled" in el.querySelector('[data-do="rules"]').attrs);
  assert.match(el.querySelector('[data-do="cycle:map"]').textContent,/Depot/); assert.ok(el.querySelector(".squad-tag.host .crown"));
  assert.deepEqual(log.party.at(-1).plan,{map:"depot",mode:"resurgence",difficulty:"expert",squadSize:3});
  press("online"); assert.equal(log.online[0].map,"depot"); assert.equal(log.online[0].rules.difficulty,"expert");
  // The host leaves: this player leads, and nobody's saved bot strength changed.
  lobby.update({party:seated([friend(3,4)],{selfId:2,hostId:2})}); assert.ok(!("disabled" in el.querySelector('[data-do="cycle:map"]').attrs));
  lobby.update({party:null}); press("online"); assert.equal(log.online[1].rules.difficulty,cleanSettings().difficulty);
  press("page:loadout"); assert.equal(log.party.at(-1).room,"ALPHA","the loadout belongs to the lobby"); press("page:settings"); assert.equal(log.party.at(-1).room,"ALPHA");
  lobby.load({map:"depot",mode:"tdm"}); assert.equal(log.party.at(-1),null,"a match does not");
  lobby.dispose();
});

// Everything together ---------------------------------------------------------
test("two games meet in the lobby and the host's Play brings both into one room",async t=>{
  const live=[]; t.after(()=>live.forEach(g=>g.dispose()));
  const s=service(t), {document}=page(t,rectOf); s.pass(0);
  replace(t,{WebSocket:class {
    constructor(url) { const room=new URL(url).searchParams.get("room"); void s.open(room).then(()=>{ this.object=s.at(room).room; this.far=s.at(room).sockets.at(-1); this.far.peer=this; this.onopen?.(); }); }
    send(text) { this.object.webSocketMessage(this.far,text); } hear(text) { this.onmessage?.({data:text}); } end(code) { this.onclose?.({code}); }
    close(code) { if (this.far?.readyState===1) { this.far.peer=null; this.far.readyState=3; this.object.webSocketClose(this.far,code); } }
  },requestAnimationFrame:done=>setTimeout(done,1),__ART_VERSION__:"test",fetch:async()=>new Response(null,{status:404})});
  // The match itself is not this test's business: the first frame of one fails, and both land in the lobby again.
  t.mock.method(console,"warn",()=>{});
  const order=[];
  function game(name,look) {
    const root=document.createElement("div"); document.body.append(root);
    const data={...person(name),look}, world={id:"testsite"}, stage={lobby:true,post:null,world,configure(){},showHero:async()=>false,warm:async()=>{},attach(){},render(){}};
    const one=createLive({root,canvas:new EventTarget(),stage:{resize(){},draw(){}},profile:{data,change(){},dispose(){}},sound:null,theatre:()=>stage,useMap:async id=>{world.id=id;},account:null});
    one.setNetClient(async options=>{ order.push({name,...options}); await later(10); order.push(name+" is in"); return {match:{world:{id:options.map},players:[],byId:()=>null},id:0,close(){}}; });
    live.push(one); one.open("home"); const el=root.querySelector(".lobby");
    return {live:one,el,data,press(action) { const b=el.querySelector(`[data-do="${action}"]`); assert.ok(!("disabled" in b.attrs),action); el.onclick({target:b}); },
      type(field,value) { const n=el.querySelector(`[data-field="${field}"]`); n.value=value; el.oninput({target:n}); }};
  }
  const a=game("Ann",2), b=game("Ben",LOOKS.findIndex(l=>l.name.toUpperCase()==="ZARA"));
  for (const g of [a,b]) { g.press("queue:online"); g.type("room","ALPHA"); await later(650); }
  assert.match(a.el.querySelector(".squad-bar").textContent,/SQUAD 2\/4/); assert.match(a.el.querySelector(".squad-tag").textContent,/^Ben.*ZARA/); assert.match(b.el.querySelector(".squad-tag").textContent,/^AnnHOST/);
  b.press("ready"); assert.ok(a.el.querySelector(".squad-tag .lit")); assert.equal(b.el.querySelector("[data-do=ready]").textContent,"READY");
  const mode=g=>g.el.querySelector('[data-do="cycle:mode"] strong').textContent, was=mode(a);
  a.press("cycle:mode"); assert.notEqual(mode(a),was); assert.equal(mode(b),mode(a),"the host's choice shows at once");
  // Ben looks around in his loadout. He is ready, so he comes along anyway.
  b.press("page:loadout"); assert.equal(a.el.querySelectorAll(".squad-tag").length,1);
  a.press("online"); for (let i=0;i<100 && order.length<4;i++) await later(10);
  assert.deepEqual(order.map(o=>o.name??o),["Ann","Ann is in","Ben","Ben is in"],"the host opens the room, then friends enter");
  for (const key of ["room","map","mode"]) assert.equal(order[2][key],order[0][key],key); assert.equal(order[0].room,"ALPHA");
  assert.equal(order[2].rules.difficulty,order[0].rules.difficulty);
  // Someone reading Settings who is not ready gets a note instead of a match.
  await later(700); assert.match(a.el.querySelector(".squad-bar")?.textContent??"",/SQUAD 2\/4/,"both meet again afterwards");
  const host=a.el.querySelector(".squad-tag.host")?b:a, guest=host===a?b:a; guest.press("page:settings"); order.length=0;
  host.press("online"); for (let i=0;i<30 && order.length<2;i++) await later(10); await later(60);
  assert.equal(order.length,2,"nobody is pulled out of a menu"); assert.match(guest.el.querySelector("[role=status]").textContent,/started the match\. Go to Play to join\./);
  for (const g of live.splice(0)) g.dispose(); await later(20);
  assert.equal(s.at("ALPHA").ctx.getWebSockets().length,0,"closing the game leaves the lobby");
});
