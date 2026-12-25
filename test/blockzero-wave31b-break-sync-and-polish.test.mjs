// Wave 31B: one break clock for every room, the result after a line that dropped,
// awards that never cover a number of the results, and Reload among the shortcuts.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {build} from "vite";
import {FpsRoom} from "../worker/fps-room.js";
import {LiveRoom} from "../worker/fps-live.js";
import * as wire from "../worker/fps-protocol.js";
import {createDirectorySession} from "../src/games/blockzero/directory-match.js";
import {createNetSession} from "../src/games/blockzero/netmatch.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {breakClock} from "../src/games/blockzero/live.js";
import {random} from "../src/games/blockzero/sim.js";
import {BREAK_SECONDS} from "../src/games/blockzero/rules.js";

const E=wire.EVENTS, HZ=wire.TICK_RATE, MANAGED="bz_eu_"+"0a".repeat(16), REST={moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,slot:-1,streak:-1};
const near=(a,b,by,what)=>assert.ok(Math.abs(a-b)<=by,`${what??""} ${a} is not within ${by} of ${b}`);
const settle=()=>new Promise(setImmediate);

/** A room and its players on one virtual clock. Every line has its own delay and can be cut. */
function network(t,room,{hz,steps,clock}) {
  t.mock.timers.enable({apis:["setTimeout","setInterval"]});
  let order=0; const mail=[], people=[];
  const net={room,
    async run(seconds,each) {
      for (let n=Math.round(seconds*hz);n>0;n--) {
        clock.now+=1000/hz; t.mock.timers.tick(1000/hz);
        mail.sort((a,b)=>a.at-b.at || a.order-b.order); while (mail.length && mail[0].at<=clock.now) mail.shift().run();
        for (const p of people) if (p.s) for (let i=0;i<steps;i++) {
          p.s.step(REST);
          for (const e of p.s.match.drain()) if (e.type==="end") p.ends.push({winner:e.winner,left:p.s.match.left,over:room.over});
        }
        room.tick(); each?.();
        if (n%10===0) await settle();
      }
    },
    /** open(Socket) starts a session. The key is what the account service knows a page by. */
    async join(open,{delay=8,key=null}={}) {
      const p={s:null,cut:false,ends:[],rounds:0,lost:0,line:null};
      class Socket {
        constructor() {
          this.readyState=0; this.bufferedAmount=0; p.line=this;
          this.peer={bufferedAmount:0,send:d=>{const c=d.slice(0);this.post(()=>this.readyState===1 && this.onmessage?.({data:c.buffer??c}));},close:code=>this.post(()=>this.end(code))};
          this.post(()=>{if (p.cut) return this.end(1006);room.connect(this.peer,{key});this.post(()=>{if (this.readyState) return;this.readyState=1;this.onopen?.();});});
        }
        post(run) {mail.push({at:clock.now+delay,order:order++,run});}
        send(d) {const c=d.slice(0);this.post(()=>room.receive(this.peer,c));}
        close(code=1000,why="") {this.post(()=>room.disconnect(this.peer,code,why,why==="Leave match"));this.end(code);}
        end(code) {if (this.readyState!==3) {this.readyState=3;this.onclose?.({code});}}
      }
      people.push(p); open(Socket).then(s=>{p.s=s;s.onround=()=>p.rounds++;s.onlost=()=>p.lost++;});
      for (let i=0;i<60 && !p.s;i++) {await net.run(.1);await settle();} assert.ok(p.s,"never got in");
      p.pull=()=>{p.cut=true;room.disconnect(p.line.peer,1006);p.line.end(1006);};
      p.back=()=>{p.cut=false;}; t.after(()=>p.s.close()); return p;
    }};
  return net;
}

// Rooms of the server browser, and every battle ----------------------------------
function directory(t,mode) {
  const clock={now:1000}, battle=mode==="br" || mode==="resurgence", room=new FpsRoom({mode,room:MANAGED,squadSize:battle?2:undefined,targetPlayers:battle?40:6,now:()=>clock.now,random:random(14)});
  room.think=()=>{}; // Nobody fights: the test decides when it is over.
  const net=network(t,room,{hz:HZ,steps:4,clock});
  return Object.assign(net,{enter:(name,options)=>net.join(WebSocketImpl=>createDirectorySession({url:"https://fps.local",hash:"",world:mapWorld("testsite"),map:"testsite",mode,room:MANAGED,
    WebSocketImpl,now:()=>clock.now,random:()=>.5,profile:{name,look:1,loadout:{primary:"scout"}},rules:battle?{squadSize:2}:undefined}),options),
  /** What the break has left, by the room's own count. */
  left() {return BREAK_SECONDS-room.over/HZ;}});
}

for (const mode of ["tdm","domination","resurgence","br"]) test("directory "+mode+": every client counts down with the room, however it came to the break",async t=>{
  const net=directory(t,mode), {room}=net, fast=await net.enter("Ana",{delay:8}), slow=await net.enter("Ben",{delay:95}), away=await net.enter("Cat",{delay:20}), blip=await net.enter("Dan",{delay:20});
  await net.run(1); assert.equal(fast.s.match.left,undefined,"no break yet"); assert.ok(fast.s.match.remaining()>30,"the match clock");
  // Cat's line breaks in the match, which ends without them. Dan's breaks in the break.
  away.pull(); await net.run(.3); const clockThen=room.timeLeftSec; room.finish(1);
  assert.equal(room.timeLeftSec,clockThen,"the match clock itself is left alone");
  const cards=new Map([fast,slow,away,blip].map(p=>[p,{}])), apart={value:0}; let frames=0;
  const watch=()=>{
    if (!room.ended) return; frames++;
    for (const [p,delay] of [[fast,.008],[slow,.095]]) {
      if (!p.s.match.finished) continue;
      assert.ok(Number.isInteger(p.s.match.left) && p.s.match.left>=0 && p.s.match.left<=BREAK_SECONDS,"left "+p.s.match.left);
      breakClock(cards.get(p),p.s.match.left,99,1/HZ); near(cards.get(p).progress*BREAK_SECONDS,net.left(),delay+.12,"the bar");
    }
    if (cards.get(fast).next!==cards.get(slow).next) apart.value++;
  };
  await net.run(2,watch); assert.deepEqual([fast.ends.length,slow.ends.length,away.ends.length],[1,1,0]);
  blip.pull(); away.back(); await net.run(1.2,watch);
  assert.equal(away.s.status==="connected" || away.s.status==="spectating",true); assert.equal(away.ends.length,1,"told how it ended");
  near(away.ends[0].left,BREAK_SECONDS-away.ends[0].over/HZ,1.05,"the frame with the result already has the right second"); assert.ok(away.ends[0].left<BREAK_SECONDS-1);
  blip.back(); await net.run(1.8,watch);
  for (const p of [fast,slow,away,blip]) {near(p.s.match.left,net.left(),1.13,"after five seconds"); assert.equal(p.rounds,0); assert.equal(p.ends.length,1,"told once"); assert.equal(p.s.match.finished,true); assert.ok(p.s.link.rotation,"has the next match");}
  assert.deepEqual([fast.s.match.left,away.s.match.left,blip.s.match.left],Array(3).fill(Math.ceil(net.left()+1/HZ)),"the same second for all");
  assert.ok(apart.value<=frames*.13,"different numbers in "+apart.value+" of "+frames+" frames");
  // The break is no outage: the badge stays as good as it was.
  assert.equal(fast.s.telemetry.packetLossPct,0); assert.equal(fast.s.link.status.dropped,0);
  await net.run(3.4,watch); assert.equal(room.ended,false); assert.equal(room.rotation,null);
  for (const p of [fast,slow,away,blip]) {assert.equal(p.rounds,1); assert.equal(p.s.match.finished,false); assert.equal(p.s.match.left,undefined,"the next match starts with its own clock"); assert.equal(p.lost,0);}
  assert.ok(fast.s.match.remaining()>30);
});

test("directory: the frames of the break are valid, newer each time, and count 8 to 1",()=>{
  for (const mode of ["tdm","resurgence"]) {
    const clock={now:0}, room=new FpsRoom({mode,room:MANAGED,squadSize:mode==="tdm"?undefined:2,targetPlayers:mode==="tdm"?6:40,now:()=>clock.now,random:random(3)}); room.think=()=>{};
    const s={got:[],bufferedAmount:0,send(d) {const p=wire.decodePacket(d); assert.ok(p || d.byteLength<40,"a frame nobody can read"); if (p?.type===wire.MSG_S2C_SNAPSHOT) this.got.push({tick:p.serverTick,left:p.timeLeftSec,wait:p.ring?.waitTicks});},close(code) {this.code=code;}};
    room.connect(s); room.receive(s,wire.encodePacket({type:wire.MSG_C2S_HELLO,name:"Ana",primary:0,secondary:4,team:1}));
    const run=n=>{for (let i=0;i<n;i++) {clock.now+=1000/HZ; if (i%30===0) room.receive(s,wire.encodePacket({type:wire.MSG_C2S_PING,timestamp:i})); room.tick();}}; run(60);
    const p=room.clients.get(s).player;
    // Everything with a clock of its own runs out in the break: smoke, cover and a redeploy.
    const cloud={actor:p.id,x:1,y:0,z:1,radius:5.2,duration:14,end:room.serverTick+60}, box=[0,0,0,1,1,1];
    room.smokes.push(cloud); room.map.boxes.push(box); room.covers.push({event:{type:wire.MSG_S2C_EVENT,event:E.SMOKE_DEPLOY,x:0,y:0,z:0,radius:1},end:room.serverTick+90,box});
    if (mode==="resurgence") room.damage(room.players.find(q=>q.team!==p.team),p,999);
    room.finish(1); s.got.length=0; const wait=p.redeployAt?p.redeployAt-room.serverTick:0;
    run(120); assert.equal(room.smokes.length,0); assert.equal(room.covers.length,0); assert.ok(!room.map.boxes.includes(box));
    if (wait) assert.ok(s.got.every(f=>f.wait===wait),"nobody is given up while the board is up");
    // Back in the middle, with nothing left of the smoke to tell.
    room.disconnect(s,1006); const token=p.token; s.code=undefined; room.connect(s); room.receive(s,wire.encodePacket({type:wire.MSG_C2S_RESUME,resumeToken:token})); assert.equal(s.code,undefined);
    run(119); assert.equal(room.ended,true); const last=s.got.length; run(1); assert.equal(room.ended,false,"eight seconds to the tick");
    const got=s.got.slice(0,last); for (let i=1;i<got.length;i++) {assert.ok(got[i].tick>=got[i-1].tick && got[i].tick-got[i-1].tick<=1); assert.ok(got[i].left<=got[i-1].left);}
    assert.deepEqual([...new Set(got.map(f=>f.left))],[8,7,6,5,4,3,2,1]);
  }
});

test("directory: a room that ends on time still says so itself, and an empty one says nothing",()=>{
  const room=new FpsRoom({mode:"ffa",targetPlayers:4,random:random(3)}); room.timeLeftSec=0; room.finish(1); assert.equal(room.timeLeftSec,0); assert.equal(room.clockSeconds(),BREAK_SECONDS);
  room.over=BREAK_SECONDS*HZ+50; assert.equal(room.clockSeconds(),0,"never below zero"); room.rotation=null; assert.equal(room.clockSeconds(),0); const {serverTick}=room; room.tick(); assert.equal(room.serverTick,serverTick,"no break, no clock");
});

// Short codes -------------------------------------------------------------------
function short(t,mode="ffa") {
  const clock={now:1000}, room=new LiveRoom({mode,map:"testsite",room:"friends",now:()=>clock.now,random:()=>.4}), net=network(t,room,{hz:60,steps:2,clock});
  return Object.assign(net,{enter:(name,options)=>net.join(WebSocketImpl=>createNetSession({wire,url:"http://test",world:mapWorld("testsite"),map:"testsite",mode,room:"friends",profile:{name,look:1},WebSocketImpl,now:()=>clock.now}),options),
    left() {return BREAK_SECONDS-room.over/60;}});
}

test("short code: a match that ends while the line is down is shown with its result",async t=>{
  const net=short(t,"tdm"), {room}=net, a=await net.enter("Ana"), b=await net.enter("Ben"); await net.run(1);
  const {match}=b.s, seat=room.players.find(s=>s.id===b.s.id); Object.assign(seat.p,{kills:7,score:700});
  b.pull(); await net.run(.3); room.match.score[0]=9; room.match.score[1]=4; room.match.goal=0; await net.run(1);
  assert.equal(room.match.finished,true); assert.equal(a.ends.length,1); assert.equal(b.ends.length,0);
  b.back(); await net.run(2);
  assert.equal(b.s.status,"connected"); assert.equal(b.s.match,match,"the match on screen stays"); assert.equal(b.rounds,0);
  assert.deepEqual(b.ends.map(e=>e.winner),[room.match.winner]); assert.ok(match.finished); assert.equal(match.winner,room.match.winner);
  assert.deepEqual([...match.score],[...room.match.score]); assert.ok(match.list.length>1,"the board has its people"); assert.equal(match.byId(b.s.id).kills,7);
  near(b.ends[0].left,BREAK_SECONDS-b.ends[0].over/60,.1); near(match.left,net.left(),.1); assert.ok(b.s.link.rotation); assert.equal(b.s.spectate,false,"it was their match");
  await net.run(net.left()+.5); assert.deepEqual([a.rounds,b.rounds],[1,1]); assert.equal(b.s.match.finished,false); assert.equal(b.ends.length,1);
});

test("short code: a line that drops in the break comes back to the same board, once",async t=>{
  const net=short(t), {room}=net, a=await net.enter("Ana"), b=await net.enter("Ben"); await net.run(1); room.match.goal=0; await net.run(1);
  const {match}=b.s; assert.equal(b.ends.length,1); const rows=match.list.length;
  for (let i=0;i<2;i++) {b.pull(); await net.run(.2); b.back(); await net.run(1.3);}
  assert.equal(b.s.status,"connected"); assert.equal(b.s.match,match); assert.equal(b.rounds,0,"no new round on the screen"); assert.equal(b.ends.length,1,"not rewarded twice");
  assert.equal(match.finished,true); assert.equal(match.list.length,rows); near(match.left,net.left(),.1); assert.equal(b.s.link.rotation.leader,a.s.id);
  await net.run(net.left()+.5); assert.equal(b.rounds,1); assert.notEqual(b.s.match,match); assert.equal(b.s.match.finished,false); assert.equal(b.s.id,a.s.id===1?2:b.s.id);
});

test("short code: whoever misses the rest of the break is in the next round",async t=>{
  const net=short(t), {room}=net, a=await net.enter("Ana"), b=await net.enter("Ben"); room.match.goal=0; await net.run(.5);
  const {match}=b.s, decided=match.tick; assert.ok(match.finished); b.pull(); await net.run(net.left()+3);
  assert.ok(room.match.tick>decided,"the new round is already older than the last one was"); b.back(); await net.run(6);
  assert.equal(b.s.status,"connected"); assert.notEqual(b.s.match,match); assert.equal(b.s.match.finished,false); assert.equal(b.rounds,1); assert.equal(b.ends.length,1); assert.equal(a.rounds,1);
});

test("short code: a page opened again in the break sees the result, earns nothing and plays on",async t=>{
  const net=short(t), {room}=net, key="c".repeat(32); await net.enter("Ana"); const b=await net.enter("Ben",{key}), {id}=b.s;
  await net.run(1); b.pull(); room.match.goal=0; await net.run(.5); assert.ok(room.match.finished);
  const again=await net.enter("Ben",{key}); await net.run(.1);
  assert.equal(again.s.id,id,"the same seat"); assert.equal(again.ends.length,1); assert.equal(again.s.match.finished,true); assert.equal(again.s.spectate,true); near(again.s.match.left,net.left(),.1);
  await net.run(net.left()+.5); assert.equal(again.rounds,1); assert.equal(again.s.match.finished,false); assert.equal(again.s.spectate,false);
});

// The real HUD in a real browser, on the processor ---------------------------------
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const flags=["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  "--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking","--disable-extensions","--mute-audio"];
const entry=`
  import {createHud} from "/src/games/blockzero/hud.js";
  import {createInput} from "/src/games/blockzero/input.js";
  import {createProfile} from "/src/games/blockzero/profile.js";
  import {matchTools} from "/src/games/blockzero/match-tools.js";
  import {ACHIEVEMENTS} from "/src/games/blockzero/awards.js";
  const root=document.querySelector("main"), errors=[];
  addEventListener("error",e=>errors.push(String(e.message))); addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));
  function game(touch,team=6) {
    const canvas=document.createElement("canvas"), cues=[]; root.append(canvas); let hud;
    const data=createProfile({storage:{getItem:()=>null,setItem() {}}}).data;
    const input=createInput({element:canvas,settings:data.settings,initialDevice:touch?"touch":"kbm",onDevice:k=>hud?.device(k)});
    hud=createHud(root,{label:input.label,touch,on:{cue:k=>cues.push(k)}}); hud.show(true); hud.device(input.device);
    const me={id:1,team:0,name:"Player",alive:true,guns:[{id:"bx14",stats:{name:"BX-14"}},{id:"m9",stats:{name:"M9"}}],gun:0,x:0,y:0,z:0};
    const tools=matchTools({hud,match:{time:9,world:{},list:[me],rules:{teams:true},byId:()=>me},input,data,looks:[{name:"Nova"}],me:()=>me,net:null,active:()=>true,reset() {},apply() {},save() {},gear() {},call() {},send() {}});
    const ranking=Array.from({length:team*2},(_,i)=>({id:i+1,team:+(i>=team),name:i?"Bento-"+(i+1):"Player",kills:21-i,deaths:6+i,assists:7,score:2860-i*200,heads:9,best:7,bot:i>0}));
    const view={alive:true,hp:100,team:0,me:1,mode:"tdm",ffa:false,time:0,matchTime:300,score:[72,61],goal:75,ranking,weapon:{id:"bx14",mag:24,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0,online:true};
    const g={hud,tools,view,cues,step:(t=.2)=>hud.update(view,t),
      /** As live.js does it: the awards first, then the end, then the results. */
      finish(awards) {
        for (const id of ["double","longshot","headshot"]) hud.event({type:"medal",name:id,points:50});
        hud.clearBanners(); for (let i=0;i<5;i++) hud.event({type:"kill",id:1,target:9,weapon:"bx14",head:true});
        for (const e of awards) hud.event(e);
        hud.event({type:"end",winner:0});
        view.end={winner:0,xp:3610,next:6,progress:.7,editable:true,maxPlayers:12,unlocked:[],plan:{map:"depot",mode:"tdm",difficulty:"standard",swap:false}}; g.step(.01);
      }};
    g.step(); return g;
  }
  const q=s=>[...root.querySelectorAll(s)], box=n=>n.getBoundingClientRect(), shown=n=>!n.closest("[hidden]") && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(a,b)=>a.right>b.left+.5 && b.right>a.left+.5 && a.bottom>b.top+.5 && b.bottom>a.top+.5;
  const NUMBERS=[".tally",".tally>div",".tally b",".tally small",".tally li",".row",".row span",".results h2",".results p",".results .earned",".next-card",".results footer"];
  /** Everything wrong with the banner where it is now. */
  function faults() {
    const out=[], ribbon=q(".ribbon")[0], section=box(q(".results section")[0]); if (!ribbon || !shown(ribbon)) return ["no banner"];
    if (!shown(q(".results")[0]) || !shown(q(".tally")[0])) out.push("no results");
    const r=box(ribbon);
    for (const s of NUMBERS) for (const n of q(s).filter(shown)) if (meet(r,box(n))) out.push("covers "+s+" "+n.textContent.slice(0,30));
    if (r.left<section.left-.5 || r.right>section.right+.5) out.push("beside the panel");
    if (r.right>innerWidth+.5 || r.left<-.5 || r.bottom>innerHeight) out.push("off screen");
    for (const n of ribbon.querySelectorAll("b,span")) { if (n.scrollWidth>n.clientWidth+1 || box(n).right>r.right+.5 || box(n).bottom>r.bottom+.5) out.push("cut off "+n.textContent); if (parseFloat(getComputedStyle(n).fontSize)<9) out.push("too small to read "+getComputedStyle(n).fontSize); }
    return [...out,...sideways()];
  }
  const sideways=()=>[document.documentElement,root,...q(".results,.results section,.results header,.results footer,.tally")].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>"scrolls sideways "+n.className);
  /** Where all the numbers are, to see that nothing moves for a banner. */
  const layout=()=>JSON.stringify(["header",...NUMBERS].flatMap(s=>q(".results "+s.replace(".results ","")).filter(shown).map(n=>{const b=box(n);return [b.left,b.top,b.width,b.height].map(Math.round);})));
  window.bz={game,errors,root,q,shown,faults,sideways,layout,box,last:ACHIEVEMENTS.reduce((a,b)=>b.name.length>a.name.length?b:a).id};`;

async function browser(t) {
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"w31b",resolveId:id=>id.endsWith("w31b-entry")?"\0w31b-entry":null,load:id=>id==="\0w31b-entry"?entry:null}],
    build:{write:false,lib:{entry:"w31b-entry",formats:["iife"],name:"W31b"}}});
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;overflow:hidden;background:#1b2d38}main{position:absolute;inset:0;overflow:hidden}</style><main></main><script>${chunk.code.replaceAll("</script","<\\/script")}</script>`;
  const server=createServer((_,res)=>res.writeHead(200,{"content-type":"text/html; charset=utf-8"}).end(html)); await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const home=join(homedir(),".cache","botbento-scratch"); mkdirSync(home,{recursive:true}); const dir=mkdtempSync(join(home,"bz-31b-")), later=ms=>new Promise(done=>setTimeout(done,ms));
  const child=spawn(chrome,[...flags,"--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],{stdio:"ignore",env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let socket,send,port,ids=0; const waiting=new Map();
  t.after(async()=>{
    const gone=new Promise(done=>child.exitCode===null?child.once("exit",done):done());
    await Promise.race([send?.("Browser.close").then(()=>gone,()=>{}),later(5000)]);
    child.kill(); await gone; socket?.close(); server.closeAllConnections(); server.close(); rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  });
  for (let i=0;i<200 && !port;i++) {await later(100); try {port=readFileSync(join(dir,"DevToolsActivePort"),"utf8").split("\n")[0];} catch {}}
  socket=new WebSocket((await (await fetch("http://127.0.0.1:"+port+"/json/list")).json()).find(x=>x.type==="page").webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done; socket.onerror=fail;});
  socket.onmessage=({data})=>{const m=JSON.parse(data), job=waiting.get(m.id); if (!job) return; waiting.delete(m.id); m.error?job[1](Error(m.error.message)):job[0](m.result);};
  send=(method,params={})=>new Promise((done,fail)=>{waiting.set(++ids,[done,fail]); socket.send(JSON.stringify({id:ids,method,params}));});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text); return result.value;
  }
  return {run,async open(width,height,{touch=false,calm=false}={}) {
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:touch}); await send("Emulation.setTouchEmulationEnabled",{enabled:touch});
    await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:calm?"reduce":"no-preference"}]});
    await send("Page.navigate",{url:"http://127.0.0.1:"+server.address().port+"/?"+Math.random()});
    for (let i=0;i<150;i++) {await later(100); if (await run("!!window.bz && document.readyState==='complete'").catch(()=>false)) return;} throw Error("page did not load");
  }};
}
const SIZES=[[1920,1080,false],[1280,720,false],[390,844,true],[320,568,true],[844,390,true]];
const wait=ms=>`new Promise(r=>setTimeout(r,${ms}))`;

test("results: RANK UP and unlock banners cover no number, move nothing and are read in full",{skip:!chrome,timeout:300000},async t=>{
  const page=await browser(t), {run}=page;
  for (const [width,height,touch] of SIZES) for (const calm of [false,true]) {
    const where=width+"x"+height+(calm?" calm":"");
    await page.open(width,height,{touch,calm}); await run(`bz.g=bz.game(${touch}); bz.g.finish([]); true`);
    assert.deepEqual(await run("bz.sideways()"),[],where); const plain=await run("bz.layout()");
    assert.ok(await run(`bz.shown(bz.q(".results header>svg")[0])`),where+" the logo, when there is nothing to celebrate");
    for (const [title,event] of [["RANK UP",{type:"rankup",rank:14,xp:13610}],["ACHIEVEMENT UNLOCKED",{type:"unlock",achievement:await run("bz.last")}]]) {
      await run(`bz.g.hud.round(); bz.g.finish([${JSON.stringify(event)}]); true`);
      // Through the whole animation: in, still, and out.
      const seen=await run(`(async()=>{const out=new Set(); let n=0; const end=performance.now()+2250;
        while (performance.now()<end) {bz.g.step(.016); for (const f of bz.faults()) out.add(f); n++; await new Promise(requestAnimationFrame);} return {out:[...out],n};})()`);
      assert.deepEqual(seen.out,[],where+" "+title); assert.ok(seen.n>8);
      assert.equal(await run(`bz.q(".ribbon b")[0].textContent`),title,where);
      if (title==="RANK UP") assert.ok(await run("bz.layout()")===plain,where+" something moved for the banner");
      await run(wait(400)); assert.equal(await run(`bz.q(".honours")[0].hidden`),true,where+" gone"); assert.ok(await run(`bz.shown(bz.q(".results header>svg")[0])`),where+" the logo is back");
    }
    assert.deepEqual(await run("bz.errors"),[],where);
  }
});

test("results: the banner's place follows the board, and nothing of it reaches the next match",{skip:!chrome,timeout:120000},async t=>{
  const page=await browser(t), {run}=page, home=()=>run(`bz.q(".honours")[0].parentElement===bz.root`), up=()=>run(`bz.shown(bz.q(".honours")[0]) && bz.q(".ribbon b")[0].textContent`);
  await page.open(1280,720); await run("bz.g=bz.game(false); true"); assert.equal(await home(),true);
  await run(`bz.g.hud.event({type:"rankup",rank:4,xp:90}); bz.g.step(); true`); assert.equal(await home(),true,"over the fight it is where it was"); assert.equal(await up(),"RANK UP");
  // The score table of a running match has the same header.
  await run("bz.g.view.scoreboard=true; bz.g.step(); true"); assert.equal(await home(),false); assert.equal(await up(),"RANK UP"); assert.deepEqual(await run("bz.faults().filter(f=>f!=='no results')"),[]);
  await run("bz.g.view.scoreboard=false; bz.g.step(); true"); assert.equal(await home(),true); assert.deepEqual(await run("bz.g.cues.filter(c=>c==='rankup')"),["rankup"],"heard once");
  // The last kill in slow motion holds it back; the results then show it whole.
  await run(`bz.g.hud.clearBanners(); bz.g.hud.event({type:"rankup",rank:5,xp:90}); bz.g.hud.event({type:"end",winner:0}); bz.g.view.finish={shooter:{name:"Bento-2",team:1},weapon:"bx14",victim:"Player",progress:.3}; bz.g.step(); true`); assert.equal(await up(),false);
  await run("bz.g.view.finish=null; bz.g.finish([]); true"); assert.equal(await home(),false); 
  for (const reset of ["round","clearBanners"]) {
    await run(`bz.g.finish([{type:"rankup",rank:6,xp:90},{type:"unlock",achievement:"arrival"}]); true`); assert.equal(await up(),"RANK UP"); assert.deepEqual(await run("bz.faults()"),[]);
    await run(`bz.g.hud.${reset}(); true`); assert.equal(await run(`bz.q(".honours")[0].hidden && !bz.q(".ribbon").length`),true,reset);
    await run(wait(2600)); assert.equal(await run(`bz.q(".ribbon").length`),0,reset+" a timer brought it back");
  }
  // Leaving the results takes a banner that still has something to say to the lobby.
  await run(`bz.g.finish([{type:"unlock",achievement:"rifle"}]); bz.g.hud.show(false); true`); assert.equal(await home(),true); assert.equal(await up(),"ACHIEVEMENT UNLOCKED");
  await run(wait(2600)); assert.equal(await run(`bz.q(".honours")[0].hidden`),true);
  await run("bz.g.hud.dispose(); true"); assert.equal(await run(`bz.q(".honours").length`),0); assert.deepEqual(await run("bz.errors"),[]);
});

test("shortcuts: Reload stands in Combat, beside Aim Down Sights, with the key of the device",{skip:!chrome,timeout:120000},async t=>{
  const page=await browser(t), {run}=page;
  for (const [width,height,touch] of SIZES) {
    const where=width+"x"+height; await page.open(width,height,{touch}); await run(`bz.g=bz.game(${touch}); bz.g.tools.action("help",true); true`);
    const groups=await run(`bz.q(".bz-group").map(g=>[g.querySelector("h3").textContent,...[...g.querySelectorAll(".bz-key-row")].map(r=>r.querySelector("span").textContent+"|"+r.querySelector("kbd").textContent)])`);
    assert.equal(groups[0][0],"Combat"); assert.deepEqual(groups[0].slice(1,4).map(r=>r.split("|")[0]),["Fire","Aim Down Sights","Reload"],where);
    assert.equal(groups.flat().filter(r=>r.startsWith("Reload")).length,1); const key=groups[0][3].split("|")[1]; if (!touch) assert.equal(key,"R"); assert.notEqual(key,"reload");
    assert.deepEqual(await run(`(()=>{const p=bz.q(".match-tools section")[0], r=bz.box(p), out=[]; if (r.left<-.5 || r.right>innerWidth+.5 || r.top<-.5 || r.bottom>innerHeight+.5) out.push("off screen"); if (p.scrollWidth>p.clientWidth+1) out.push("sideways");
      for (const n of p.querySelectorAll(".bz-key-row>*")) if (n.scrollWidth>n.clientWidth+1) out.push("clipped "+n.textContent); return out;})()`),[],where);
  }
});
