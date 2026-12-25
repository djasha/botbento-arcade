// Wave 29A: the Next Match card on the results, the break clock everybody in a
// room shares, and a footer that says whom a match is waiting for.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {homedir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {build} from "vite";
import {LiveRoom} from "../worker/fps-live.js";
import * as wire from "../worker/fps-protocol.js";
import {createNetSession} from "../src/games/blockzero/netmatch.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {breakClock} from "../src/games/blockzero/live.js";
import {nextLabel, planRole, planStatus} from "../src/games/blockzero/hud.js";
import {BREAK_SECONDS} from "../src/games/blockzero/rules.js";

const near=(a,b,by,what)=>assert.ok(Math.abs(a-b)<=by,`${what??""} ${a} is not within ${by} of ${b}`);

// The break clock ---------------------------------------------------------------
test("clock: without a room the time since the end counts down, and never below zero",()=>{
  const end={};
  for (const left of [null,undefined,NaN,Infinity]) {
    breakClock(end,left,0,.016); assert.deepEqual([end.next,end.progress],[BREAK_SECONDS,1]);
    breakClock(end,left,2.5,.016); assert.equal(end.next,6); near(end.progress,5.5/8,1e-9);
    breakClock(end,left,BREAK_SECONDS,.016); assert.deepEqual([end.next,end.progress],[0,0]);
    breakClock(end,left,99,.016); assert.deepEqual([end.next,end.progress],[0,0]);
  }
});

test("clock: the room's word goes before the local one, kept between 0 and the whole break",()=>{
  // Somebody who comes back three seconds before the start sees three, not eight.
  const late={}; breakClock(late,2.9,0,.016); assert.equal(late.next,3); near(late.progress,2.9/8,1e-9);
  const over={}; breakClock(over,340,5,.016); assert.deepEqual([over.next,over.progress],[BREAK_SECONDS,1]);
  const under={}; breakClock(under,-2,1,.016); assert.deepEqual([under.next,under.progress],[0,0]);
  // A room that opens another break starts everybody again.
  const again={}; breakClock(again,.2,0,.016); breakClock(again,8,0,.016); assert.equal(again.next,8);
});

test("clock: smooth between frames, through jitter, a lost line and a hidden tab",()=>{
  const end={}, dt=1/120; let last=Infinity, lastNext=Infinity, told=8;
  for (let i=0;i<120*6;i++) {
    const real=8-i*dt;
    // Sixty frames a second, each up to 40 ms late.
    if (i%2===0) told=Math.min(8,real+(i*7919%41)/1000);
    breakClock(end,told,i*dt,dt);
    const rest=end.progress*8;
    assert.ok(rest<=last+1e-9,"the bar went back"); assert.ok(end.next<=lastNext,"the number went back"); assert.ok(last===Infinity || last-rest<.05,"the bar jumped "+(last-rest));
    near(rest,real,.06,"at "+real); last=rest; lastNext=end.next;
  }
  // The line is down: the last word stands still, the time does not.
  for (let i=0;i<120;i++) breakClock(end,told,0,dt);
  near(end.progress*8,last-1,.01,"while the line is down");
  // Back after a pause in which no frame was drawn.
  const tab={}; breakClock(tab,7.5,.5,dt); breakClock(tab,3.2,.51,dt); near(tab.progress*8,3.2,1e-9); assert.equal(tab.next,4);
});

/** A room and its players on one virtual clock, each with a line of its own. */
function network(options={}) {
  let time=1000, order=0, beat=0; const mail=[], room=new LiveRoom({now:()=>time,random:()=>.4,map:"testsite",mode:"ffa",room:"friends",...options});
  const line=delay=>class {
    constructor() {
      this.readyState=0; this.bufferedAmount=0;
      this.peer={bufferedAmount:0,send:d=>{const c=d.slice(0);this.post(()=>this.readyState===1 && this.onmessage?.({data:c.buffer??c}));},close:code=>this.post(()=>this.end(code))};
      this.post(()=>{room.connect(this.peer);this.post(()=>{this.readyState=1;this.onopen?.();});});
    }
    post(run) {mail.push({at:time+delay,order:order++,run});}
    send(d) {const c=d.slice(0);this.post(()=>room.receive(this.peer,c));}
    close(code=1000,why="") {this.post(()=>room.disconnect(this.peer,code,why,why==="Leave match"));this.end(code);}
    end(code) {if (this.readyState!==3) {this.readyState=3;this.onclose?.({code});}}
  };
  const net={room,
    async run(seconds,each=()=>{}) {
      for (let n=Math.round(seconds*120);n>0;n--) {
        time+=1000/120; mail.sort((a,b)=>a.at-b.at || a.order-b.order); while (mail.length && mail[0].at<=time) mail.shift().run();
        each(); if (++beat%2===0) room.tick(); if (n%60===0) await null;
      }
    },
    async join(name,delay) {
      let out; createNetSession({wire,url:"http://test",world:mapWorld("testsite"),map:"testsite",mode:"ffa",room:"friends",profile:{name,look:1},WebSocketImpl:line(delay),now:()=>time}).then(s=>out=s);
      for (let i=0;i<60 && !out;i++) {await net.run(.1);await new Promise(setImmediate);} assert.ok(out,name+" never got in"); return out;
    }};
  return net;
}

test("room: every client reads the same second, on a fast line and a slow one",async()=>{
  const net=network(), a=await net.join("Ana",8), b=await net.join("Ben",95), rest={moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,slot:-1,streak:-1};
  assert.ok(a.match.left>60,"while the match runs this is the match clock");
  net.room.match.goal=0; let ended=0;
  const step=()=>{for (const s of [a,b]) {s.step(rest); if (s.match.drain().some(e=>e.type==="end")) {ended++;assert.ok(s.match.left<=BREAK_SECONDS,"the frame that ends a match already says how long the break is: "+s.match.left);}}};
  await net.run(.5,step); assert.equal(ended,2);
  const [ea,eb]=[{},{}]; let apart=0, seen=new Set();
  await net.run(6.5,()=>{
    step(); const left=BREAK_SECONDS-net.room.over/60;
    // Ben's own clock is far off. It must not matter.
    breakClock(ea,a.match.left,0,1/120); breakClock(eb,b.match.left,5,1/120);
    near(ea.progress*8,left,.05,"Ana"); near(eb.progress*8,left,.13,"Ben"); seen.add(eb.next); if (ea.next!==eb.next) apart++;
  });
  assert.deepEqual([...seen],[8,7,6,5,4,3,2].filter(n=>seen.has(n))); assert.ok(seen.size>=6);
  assert.ok(apart/780<.13,"different numbers in "+apart+" of 780 frames");
  assert.equal(a.link.rotation.leader,a.id); assert.equal(b.link.rotation.leader,a.id); assert.notEqual(b.id,a.id);
  a.close(); b.close();
});

// What the card and the button say ------------------------------------------------
test("words: status, role and button",()=>{
  const plan={map:"depot",mode:"tdm",difficulty:"standard",swap:false};
  assert.equal(planStatus(plan),"Standard bots · Keep teams"); assert.equal(planStatus({...plan,swap:true,difficulty:"expert"}),"Expert bots · Swap teams");
  assert.equal(planStatus({...plan,difficulty:"off"}),"No bots · Keep teams"); assert.equal(planStatus({...plan,mode:"ffa"}),"Standard bots");
  assert.equal(planStatus({...plan,mode:"resurgence",squadSize:2}),"Standard bots · Duo"); assert.match(planStatus({...plan,mode:"br"}),/^Standard bots · (Solo|Duo|Trio|Quads)$/);
  assert.equal(planStatus({...plan,mode:"domination"}),"Standard bots · Keep teams");
  assert.deepEqual([planRole(true,true),planRole(false,true),planRole(true,false)],["YOU CHOOSE NEXT MATCH","HOST SELECTING","AUTO-ROTATE"]);
  assert.deepEqual([nextLabel(true,6),nextLabel(true,0),nextLabel(true)],["Next Match (6s)","Play Next Match","Play Next Match"]);
  assert.deepEqual([nextLabel(false,5),nextLabel(false,0)],["Waiting for host · 5s","Waiting for host"]);
});

// The results in a real browser, on the processor -----------------------------------
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const flags=["--headless","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking"];
const SIZES=[[1920,1080,false],[1280,720,false],[390,844,true],[320,568,true],[844,390,true]];
const entry=`
  import { createHud } from "/src/games/blockzero/hud.js";
  import { createInput } from "/src/games/blockzero/input.js";
  import { mapNames } from "/src/games/blockzero/maps/catalog.js";
  const touch=location.hash==="#touch", root=document.querySelector("main"), where=innerWidth+"x"+innerHeight+" ", $=s=>root.querySelector(s);
  const errors=[]; addEventListener("error",e=>errors.push(String(e.message))); const report=console.error; console.error=(...a)=>{ errors.push(a.join(" ")); report(...a); };
  const check=(ok,name)=>{ if(!ok) throw Error(where+name); };
  const same=(a,b,name)=>check(JSON.stringify(a)===JSON.stringify(b),name+": "+JSON.stringify(a)+" is not "+JSON.stringify(b));
  const box=n=>n.getBoundingClientRect(), shown=n=>!!n && !n.closest("[hidden]") && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const json=n=>{ const p=box(n); return JSON.stringify([Math.round(p.left),Math.round(p.top),Math.round(p.right),Math.round(p.bottom)]); };
  const meet=(a,b)=>{ const p=box(a), q=box(b); return p.right>q.left+.5 && q.right>p.left+.5 && p.bottom>q.top+.5 && q.bottom>p.top+.5; };
  // Every painting of a blueprint starts by asking for the context.
  let paints=0; const context=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(...a) { if(this.closest(".next-card")) paints++; return context.apply(this,a); };
  (async()=>{ try {
    const canvas=document.createElement("canvas"); root.append(canvas);
    const input=createInput({element:canvas,settings:{keys:{}},initialDevice:touch?"touch":"kbm",onDevice:k=>hud.device(k)});
    let again=0, left=0, picked=null;
    const hud=createHud(root,{label:input.label,touch,on:{again:()=>again++,leave:()=>left++,pick:p=>picked=p}}); hud.show(true); hud.device(touch?"touch":"kbm");
    const ranking=Array.from({length:12},(_,i)=>({id:i+1,team:i%2,name:i===1?"Rook_The_Unreasonably_Long_Name":"Bento-"+(i+1),kills:12-i,deaths:4,assists:2,score:1200-i*90,heads:3,best:4,bot:i>3}));
    const view={alive:true,hp:100,team:0,me:1,mode:"tdm",ffa:false,time:0,matchTime:10,score:[75,61],goal:75,ranking,weapon:{id:"bx14",mag:24,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0,online:true};
    const tick=(t=.2)=>hud.update(view,t), card=$(".next-card"), blueprint=card.querySelector("canvas"), go=$('[data-end="again"]'), leave=$('[data-end="leave"]'), footer=$(".results footer"), section=$(".results section");
    const role=card.querySelector("em"), clock=card.querySelector(".next-side span"), bar=card.querySelector("u"), words=go.lastElementChild, name=card.querySelector("strong"), mode=card.querySelector("p b"), status=card.querySelector("p span");
    tick(); check(card.hidden && !paints && blueprint.width===0,"nothing before the end");
    hud.event({type:"end",winner:0});
    view.end={winner:0,next:6,progress:.7,editable:true,maxPlayers:12,plan:{map:"verdantnexus",mode:"tdm",difficulty:"standard",swap:false}}; tick();

    // The structure that was there stays.
    check(footer.firstElementChild===leave && footer.lastElementChild===go && footer.querySelectorAll("[data-next]").length===4 && $(".tally") && $(".row.mvp"),"the results keep their parts");
    check(card.compareDocumentPosition(footer.querySelector(".bz-next")) & Node.DOCUMENT_POSITION_FOLLOWING,"card before the selectors");

    /** The whole card is on the screen, inside the results, and nothing of it is cut or covered. */
    function placed(what) {
      const s=box(section), c=box(card);
      check(shown(card) && c.left>=s.left && c.right<=s.right+.5 && c.top>=0 && c.bottom<=innerHeight+.5,what+" card "+json(card)+" in "+json(section));
      for(const n of [document.documentElement,root,$(".results"),section,footer,card]) check(n.scrollWidth<=n.clientWidth+1,what+" scrolls sideways "+n.className+" "+n.scrollWidth+">"+n.clientWidth);
      const parts=[blueprint,name,mode,status,role,clock].filter(shown);
      for(const n of parts) { const p=box(n); check(p.left>=c.left-.5 && p.right<=c.right+.5 && p.top>=c.top-.5 && p.bottom<=c.bottom+.5,what+" leaves the card "+n.className+n.tagName+json(n)); check(n===blueprint || n.scrollWidth<=n.clientWidth+1 || getComputedStyle(n).display==="inline",what+" cut off "+n.textContent); }
      for(const a of parts) for(const b of parts) if(a!==b) check(!meet(a,b),what+" "+a.textContent+" meets "+b.textContent+json(a)+json(b));
      const controls=[leave,go,footer.querySelector(".bz-next")];
      for(const n of controls) { check(shown(n) && box(n).bottom<=innerHeight+.5,what+" control off screen "+n.textContent+json(n)); check(!meet(n,card),what+" card meets "+n.textContent); }
      check(box(card).bottom<=box(controls[2]).top && box(controls[2]).bottom<=Math.min(box(leave).top,box(go).top)+.5 && !meet(leave,go),what+" stacked");
      for(const b of [leave,go,...footer.querySelectorAll(".bz-choice>.bz-option")]) check(b.scrollWidth<=b.clientWidth+1 && getComputedStyle(b).whiteSpace==="nowrap",what+" text does not fit "+b.textContent);
      if(touch) for(const b of [leave,go,...footer.querySelectorAll(".bz-choice>.bz-option")]) check(box(b).height>=28,what+" too small to tap "+b.textContent+json(b));
    }

    // The host.
    same([name.textContent,mode.textContent,status.textContent,role.textContent,clock.textContent,words.textContent],["Verdant Nexus","Team Deathmatch","Standard bots · Keep teams","YOU CHOOSE NEXT MATCH","Starting in 6s","Next Match (6s)"],"host");
    check(card.querySelector("small").textContent==="NEXT MATCH" && role.classList.contains("mine") && !go.disabled && bar.style.transform==="scaleX(0.7)","host card "+bar.style.transform);
    placed("host"); go.click(); check(again===1,"the host starts at once");
    if(innerWidth>=1280) check(section.scrollHeight<=innerHeight && [...section.querySelectorAll(".row")].filter(shown).at(-1).getBoundingClientRect().bottom<=box(footer).top+.5,"both teams on one screen "+json(section));
    // The blueprint is a picture of this map, at the size it is shown.
    const pixels=()=>{ const d=context.call(blueprint,"2d").getImageData(0,0,blueprint.width,blueprint.height).data; let sum=0; const tones=new Set(); for(let i=0;i<d.length;i+=16) { sum=(sum*31+d[i]*65536+d[i+1]*256+d[i+2])>>>0; tones.add(d[i]>>4|(d[i+1]>>4)<<4|(d[i+2]>>4)<<8); } return [sum,tones.size]; };
    check(paints===1 && blueprint.width>=blueprint.clientWidth && Math.abs(blueprint.width/blueprint.height-blueprint.clientWidth/blueprint.clientHeight)<.05,"painted once, crisp "+paints+" "+blueprint.width+"x"+blueprint.height);
    const first=pixels(); check(first[1]>12,"a drawing "+first);

    // Frames on which nothing changed write nothing and paint nothing.
    const seen=new MutationObserver(()=>{}), what={subtree:true,childList:true,attributes:true,characterData:true};
    function still(name) { tick(); seen.observe(footer,what); for(let i=0;i<120;i++) tick(.016); const n=seen.takeRecords(); seen.disconnect(); check(!n.length,name+" rewrote "+n.map(r=>r.type+r.attributeName+" "+r.target.nodeName)); }
    still("host");
    // The room repeats its plan as a new object. A running clock moves the bar on every frame.
    view.end.plan={...view.end.plan}; still("the same plan again"); check(paints===1,"painted again "+paints);
    let moved=0, was=bar.style.transform; for(let i=0;i<30;i++) { view.end.progress-=.002; tick(.004); if(bar.style.transform!==was) moved++; was=bar.style.transform; }
    check(moved===30 && paints===1,"the bar moves smoothly "+moved+" "+paints);

    // Another plan: text for another mode, a painting only for another map.
    view.end.plan={...view.end.plan,swap:true,difficulty:"expert"}; tick(); check(status.textContent==="Expert bots · Swap teams" && paints===1,"swap "+status.textContent);
    for(const map of Object.keys(mapNames)) { view.end.plan={map,mode:"tdm",difficulty:"hardened",swap:true}; tick(); check(name.textContent===mapNames[map],map); placed(map); }
    check(paints===1+Object.keys(mapNames).length-(Object.keys(mapNames)[0]==="verdantnexus"),"one painting for each map "+paints);
    view.end.plan={map:"neorebirth",mode:"tdm",difficulty:"standard",swap:false}; tick(); check(pixels()[0]!==first[0],"another map, another picture");
    // Choosing on the page reaches the game.
    footer.querySelectorAll(".bz-choice")[3].querySelector("button:last-child").click(); check(picked?.swap && picked.map==="neorebirth","pick "+JSON.stringify(picked));
    // Battles name their squads.
    Object.assign(view.end,{managed:true,maxPlayers:48,plan:{map:"neorebirth",mode:"resurgence",difficulty:"standard",swap:false,squadSize:4}}); tick(); same([mode.textContent,status.textContent],["Resurgence BR","Standard bots · Quads"],"battle"); placed("battle");

    // The last seconds, and the start.
    view.end.next=3; tick(); check(card.classList.contains("soon"),"last seconds"); view.end.next=0; view.end.progress=0; tick();
    same([clock.textContent,words.textContent,bar.style.transform],["Starting now…","Play Next Match","scaleX(0)"],"zero"); placed("zero");

    // Everybody else in the room.
    Object.assign(view.end,{editable:false,next:5,progress:.6}); tick();
    same([role.textContent,words.textContent,clock.textContent],["HOST SELECTING","Waiting for host · 5s","Starting in 5s"],"follower");
    check(shown(go) && go.disabled && !role.classList.contains("mine") && !card.classList.contains("soon"),"waits, in plain sight"); go.click(); check(again===1,"and starts nothing");
    check([...footer.querySelectorAll(".bz-choice>.bz-option")].every(b=>b.disabled) && !leave.disabled,"only leaving is open"); placed("follower"); still("follower");
    // On a controller the first button that works takes the focus.
    document.activeElement?.blur?.(); hud.resultsKey("ArrowLeft"); check(document.activeElement===leave,"focus on "+document.activeElement?.textContent); hud.resultsKey("Enter"); check(left===1,"leaves");
    view.end.next=0; tick(); check(words.textContent==="Waiting for host" && go.disabled,"waits at zero");
    // The host left, and this player is the host now.
    Object.assign(view.end,{editable:true,next:4,progress:.5}); tick(); check(!go.disabled && words.textContent==="Next Match (4s)" && role.textContent==="YOU CHOOSE NEXT MATCH","promoted");
    // Against bots nobody has to choose.
    view.online=false; tick(); check(role.textContent==="AUTO-ROTATE" && !go.disabled && shown(go) && words.textContent==="Next Match (4s)","offline "+role.textContent); placed("offline"); view.online=true;

    // Nothing of it reaches the next match.
    for(const reset of ["round","clearBanners"]) {
      tick(); check(shown(card) && blueprint.width>0,reset+" had a card"); const before=paints;
      hud[reset](); check(card.hidden && blueprint.width===0 && blueprint.height===0 && bar.style.transform==="",reset+" clears the card");
      check(!card.getAnimations({subtree:true}).length,reset+" animation"); tick(); check(paints===before+1 && shown(card) && bar.style.transform==="scaleX(0.5)","after "+reset+" it is painted once "+(paints-before));
    }
    hud.show(false); check(card.hidden && blueprint.width===0,"hidden with the HUD");
    delete view.end; hud.show(true); hud.round(); const before=paints; for(let i=0;i<20;i++) tick(.05); check($(".results").hidden && card.hidden && paints===before,"the next match starts clean");
    // Results without a plan have no card, and no button that does nothing.
    view.online=false; hud.event({type:"end",winner:1}); tick(); check(card.hidden && go.hidden && shown(leave),"no plan, no card");

    check(errors.length===0,"errors: "+errors.join(" | "));
    input.dispose(); hud.dispose(); parent.postMessage("PASS","*");
  } catch(e) { parent.postMessage(where+e.message+"\\n"+e.stack,"*"); } })();`;

test("the card, the clock and the footer fit at 1920, 1280, 390, 320 and sideways",{skip:!chrome,timeout:300000},async()=>{
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"w29a",resolveId:id=>id.endsWith("w29a-entry")?"\0w29a-entry":null,load:id=>id==="\0w29a-entry"?entry:null}],
    build:{write:false,lib:{entry:"w29a-entry",formats:["iife"],name:"W29a"}}});
  const home=join(homedir(),".cache","botbento-scratch"); mkdirSync(home,{recursive:true});
  const dir=mkdtempSync(join(home,"bz-29a-"));
  try {
    writeFileSync(join(dir,"frame.html"),`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}</style><main style="position:absolute;inset:0;overflow:hidden"></main><script>${chunk.code}</script>`);
    writeFileSync(join(dir,"index.html"),`<!doctype html><meta charset="utf-8"><body><script>const said=[]; onmessage=e=>{ said.push(e.data); if(said.length===${SIZES.length}) document.body.textContent=said.every(s=>s==="PASS")?"ALL PASS":said.filter(s=>s!=="PASS").join("\\n"); };</script>
      ${SIZES.map(([w,h,touch])=>`<iframe width="${w}" height="${h}" style="border:0" src="frame.html${touch?"#touch":""}"></iframe>`).join("")}</body>`);
    const html=execFileSync(chrome,[...flags,"--window-size=1920,1080","--virtual-time-budget=12000","--user-data-dir="+join(dir,"user"),"--dump-dom",pathToFileURL(join(dir,"index.html")).href],
      {env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""},timeout:240000,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:3e7});
    assert.match(html,/<body>ALL PASS<\/body>/,html.slice(html.indexOf("<body>"),html.indexOf("<body>")+3000));
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
