// Wave 29B: the comms panel's mic badge, speaker pills, quality badge and quick
// callouts; the radio, squad audio and shortcut menus of the match.
// BZ29B_CAPTURE=1 also writes the screenshots in docs/performance/blockzero-wave29b/.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {build} from "vite";
import {createVoiceController} from "../src/games/blockzero/comms.js";

const CALLS=["Enemy Spotted","Need Backup","Push","Fall Back","Hold","Roger"];
const later=ms=>new Promise(done=>setTimeout(done,ms));

test("voice says when the microphone is really sending, and announces each change of push to talk",async t=>{
  const track={enabled:false,stop() {}}, stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  class Audio {resume=async()=>{}; close=async()=>{}; createMediaStreamSource() {return {connect() {},disconnect() {}};} createAnalyser() {return {disconnect() {},getFloatTimeDomainData() {}};}}
  for (const [key,value] of Object.entries({navigator:{mediaDevices:{getUserMedia:async()=>stream}},RTCPeerConnection:class {},AudioContext:Audio})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  }
  let changes=0;
  const net={welcome:{playerId:1,team:1},status:{state:"connected"},setVoiceState:()=>true,muteVoice() {},subscribeComms:()=>()=>{}};
  const voice=createVoiceController({net,rtcConfig:{iceServers:[]},onChange:()=>changes++});
  t.after(()=>voice.destroy());
  assert.equal(voice.live,false);
  await voice.enableVoice();
  assert.equal(voice.live,false,"push to talk starts closed");
  changes=0; voice.setPushToTalk(true);
  assert.equal(voice.live,true); assert.equal(track.enabled,true); assert.equal(changes,1);
  voice.setPushToTalk(true); assert.equal(changes,1,"a held key is not news");
  voice.setPushToTalk(false); assert.equal(voice.live,false); assert.equal(changes,2);
  voice.setOpenMic(true); assert.equal(voice.live,true,"an open mic is live with nobody talking");
  voice.setSelfMuted(true); assert.equal(voice.live,false); assert.equal(track.enabled,false);
  voice.setSelfMuted(false); voice.setDeafened(true); assert.equal(voice.live,false);
  voice.setDeafened(false); assert.equal(voice.live,true);
  await voice.enableVoice(false); assert.equal(voice.live,false);
});

test("radio and quick callouts send the exact words the radar relay listens for",()=>{
  const read=name=>readFileSync(new URL("../src/games/blockzero/"+name,import.meta.url),"utf8");
  const heard=new RegExp(/\/\^\((Enemy Spotted\|[^)]+)\)\$\//.exec(read("live.js"))[1].split("|").map(w=>"^"+w+"$").join("|"));
  for (const call of CALLS) assert.match(call,heard);
  assert.ok(read("match-tools.js").includes("const calls="+JSON.stringify(CALLS)+";"));
  assert.deepEqual([...read("comms.js").matchAll(/\["([A-Z][A-Za-z ]+)","(?:threat|advance|tactical|ack)"\]/g)].map(m=>m[1]),CALLS);
});

// The real modules in a real browser, on the processor -------------------------
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const flags=["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  "--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking","--disable-extensions","--mute-audio"];
const entry=`
  import {createHud} from "/src/games/blockzero/hud.js";
  import {createInput} from "/src/games/blockzero/input.js";
  import {createProfile} from "/src/games/blockzero/profile.js";
  import {matchTools} from "/src/games/blockzero/match-tools.js";
  import {createFpsComms} from "/src/games/blockzero/comms.js";
  const root=document.querySelector("main"), errors=[], sent=[];
  addEventListener("error",e=>errors.push(String(e.message)));
  addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));
  let mic=0;

  /** The match HUD with its tools, as live.js mounts them. The voice link is a stand-in. */
  function game(touch) {
    const canvas=document.createElement("canvas"); root.append(canvas);
    let hud;
    const data=createProfile({storage:{getItem:()=>null,setItem() {}}}).data;
    const input=createInput({element:canvas,settings:data.settings,initialDevice:touch?"touch":"kbm",onDevice:k=>hud?.device(k)});
    hud=createHud(root,{label:input.label,touch,on:{}}); hud.show(true); hud.device(input.device);
    if (touch) root.querySelector(".bz-touch").hidden=false;
    const state={enabled:false,pending:false,channel:0,openMic:false,deafened:false,speaking:false,listenOnly:false,error:""}, muted=new Set();
    const voice={state,speakers:new Map(),level:.62,selfMuted:false,live:false,
      get enabled() {return state.enabled;},enableVoice:async on=>{state.enabled=on;},setSelfMuted(v) {this.selfMuted=v;},setDeafened(v) {state.deafened=v;},
      isMuted:id=>muted.has(id),toggleMute(id) {muted.has(id)?muted.delete(id):muted.add(id);},volume:()=>.8,setVolume() {},
      isSpeaking(id) {return this.speakers.has(id);}};
    const me={id:1,team:1,name:"Vex",alive:true,spawned:0,x:0,y:0,z:0,spawnX:0,spawnY:0,spawnZ:0,engaged:true,gun:0,knife:false,
      guns:[{id:"bx14",stats:{name:"BX-14"}},{id:"m9",stats:{name:"M9"}}]};
    const list=[me,{id:2,team:1,name:"Kestrel"},{id:3,team:1,name:"Rook_The_Unreasonably_Long_Name"},{id:4,team:2,name:"Warden"},{id:5,team:1,name:"Bot",bot:true}];
    const match={time:120,world:{},list,rules:{teams:true},byId:id=>list.find(p=>p.id===id)};
    const make=()=>matchTools({hud,match,input,data,looks:[{name:"Nova"}],me:()=>me,net:{voice,link:{voiceMode:"open"}},active:()=>true,
      reset() {},apply() {},save() {},gear() {},call() {},send:text=>sent.push(text)});
    const tools=make();
    const view={alive:true,hp:86,team:1,me:1,mode:"tdm",ffa:false,time:431,matchTime:120,score:[31,27],goal:75,
      ranking:[{id:1,team:1,name:"Vex",kills:9},{id:4,team:2,name:"Warden",kills:8}],weapon:{id:"bx14",mag:24,size:30,reserve:90,name:"BX-14"},
      other:{id:"m9"},voice:"Kestrel, Warden are talking",frags:1,streak:2,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0,online:true,fps:60,ping:38};
    const step=()=>{hud.update(view,.016); tools.update(.016);};
    step();
    // A busy chat under the dock.
    for (const text of ["Two on the north stairs","Flank left","On my way"]) hud.said({name:"Kestrel",text,team:true,side:"#4fe9da"});
    return {hud,input,tools,voice,match,list,make,step};
  }

  /** The stand-alone comms panel, over a room that never leaves the page. */
  function panel() {
    const track={enabled:false,stop() {}}, stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
    Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async()=>stream}});
    window.RTCPeerConnection=class {close() {} addTransceiver() {} async getStats() {return new Map();}};
    window.AudioContext=class {resume=async()=>{}; close=async()=>{}; createMediaStreamSource() {return {connect() {},disconnect() {}};}
      createAnalyser() {return {disconnect() {},getFloatTimeDomainData:a=>a.fill(mic)};}};
    const listeners=[], canvas=document.createElement("canvas"); root.append(canvas);
    const net={voiceMode:"open",status:{state:"connected",rttMs:38,dropRate:0},
      welcome:{playerId:1,team:1,mode:"tdm",roomCode:"ROOM",mapId:"testsite",roster:[{id:2,name:"Kestrel"},{id:3,name:"Rook_The_Unreasonably_Long_Name"}]},
      sendChat:(text,channel)=>{sent.push([text,channel]);return true;},setTyping() {},useAbility() {},muteVoice() {},setVoiceState:()=>true,sendVoiceSignal:()=>true,
      subscribeComms(l) {listeners.push(l);return ()=>listeners.splice(listeners.indexOf(l),1);}};
    const comms=createFpsComms({net,canvas,root,rtcConfig:{iceServers:[]},active:()=>true});
    const ui=root.lastElementChild.shadowRoot;
    const tell=(name,value)=>{for (const l of [...listeners]) l[name]?.(value);};
    return {comms,net,ui,tell,
      talk(id,team,on=1) {tell("onVoiceState",{senderId:id,senderTeam:team,enabled:1,speaking:on,canReceive:1,canSend:0,version:1});}};
  }
  window.bz={game,panel,sent,errors,set mic(v) {mic=v;},root};`;

/** A sandboxed page, as the Arcade embeds a game: scripts, and no allow-forms. */
async function browser(t) {
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"w29b",resolveId:id=>id.endsWith("w29b-entry")?"\0w29b-entry":null,load:id=>id==="\0w29b-entry"?entry:null}],
    build:{write:false,lib:{entry:"w29b-entry",formats:["iife"],name:"W29b"}}});
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    html,body{margin:0;height:100%;overflow:hidden}
    body{background:radial-gradient(ellipse at 62% 34%,#35566a,#1b2d38 46%,#0b1218)}
    main{position:absolute;inset:0;overflow:hidden}canvas{position:absolute;inset:0;width:100%;height:100%}
    /* src/style.css, around every game page. */
    kbd{background:#d8d4c8;border:0;border-radius:7px;padding:7px 10px;font:600 13px ui-monospace,monospace;justify-self:start;white-space:nowrap}
  </style><main></main><script>${chunk.code.replaceAll("</script","<\\/script")}</script>`;
  const server=createServer((_,res)=>res.writeHead(200,{"content-type":"text/html; charset=utf-8","content-security-policy":"sandbox allow-scripts"}).end(html));
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const home=join(homedir(),".cache","botbento-scratch"); mkdirSync(home,{recursive:true});
  const dir=mkdtempSync(join(home,"bz-29b-"));
  const child=spawn(chrome,[...flags,"--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],
    {stdio:"ignore",env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let socket,send;
  t.after(async()=>{
    // Ask the browser to close, so its helpers are done with the profile before it is removed.
    const gone=new Promise(done=>child.exitCode===null?child.once("exit",done):done());
    await Promise.race([send?.("Browser.close").then(()=>gone,()=>{}),later(5000)]);
    child.kill(); await gone; socket?.close(); server.closeAllConnections(); server.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  });
  let port;
  for (let i=0;i<200 && !port;i++) {await later(100); try {port=readFileSync(join(dir,"DevToolsActivePort"),"utf8").split("\n")[0];} catch {}}
  const targets=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  socket=new WebSocket(targets.find(x=>x.type==="page").webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done; socket.onerror=fail;});
  let ids=0; const waiting=new Map();
  socket.onmessage=({data})=>{const m=JSON.parse(data), job=waiting.get(m.id); if (!job) return; waiting.delete(m.id); m.error?job[1](Error(m.error.message)):job[0](m.result);};
  send=(method,params={})=>new Promise((done,fail)=>{waiting.set(++ids,[done,fail]); socket.send(JSON.stringify({id:ids,method,params}));});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  return {run,
    async open(width,height,{touch=false,calm=false}={}) {
      await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:touch});
      await send("Emulation.setTouchEmulationEnabled",{enabled:touch});
      await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:calm?"reduce":"no-preference"}]});
      await send("Page.navigate",{url:"http://127.0.0.1:"+server.address().port+"/?"+Math.random()});
      for (let i=0;i<150;i++) {await later(100); if (await run("!!window.bz && document.readyState==='complete'").catch(()=>false)) return;}
      throw Error("page did not load");
    },
    /** A real pointer press on the middle of the element the expression finds. */
    async click(expression) {
      const at=await run(`(()=>{const n=${expression};n.scrollIntoView({block:"nearest"});const r=n.getBoundingClientRect();
        if (!r.width) throw Error("not shown: "+n.outerHTML);return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      for (const type of ["mousePressed","mouseReleased"]) await send("Input.dispatchMouseEvent",{type,...at,button:"left",clickCount:1});
    },
    async key(code,type="press") {
      const named={Enter:["Enter",13,"\r"],Escape:["Escape",27]}[code];
      const key=named?.[0]??code.replace(/^(Key|Digit)/,"").toLowerCase(), text=named?named[2]:key;
      const event={code,key,windowsVirtualKeyCode:named?.[1]??key.toUpperCase().charCodeAt(0)};
      if (type!=="up") await send("Input.dispatchKeyEvent",{type:text?"keyDown":"rawKeyDown",...event,...text&&{text}});
      if (type!=="down") await send("Input.dispatchKeyEvent",{type:"keyUp",...event});
    },
    type:text=>send("Input.insertText",{text}),
    async shot(name) {
      if (process.env.BZ29B_CAPTURE!=="1") return;
      const out=new URL("../docs/performance/blockzero-wave29b/",import.meta.url); mkdirSync(out,{recursive:true});
      await later(450);
      const {data}=await send("Page.captureScreenshot",{format:"webp",quality:92});
      writeFileSync(new URL(name+".webp",out),Buffer.from(data,"base64"));
    },
  };
}

const UI="bz.p.ui.querySelector";
const settle="new Promise(r=>setTimeout(r,60))";

test("comms panel: mic badge, speaker pills, quality colours and one-tap callouts, sandboxed",{skip:!chrome,timeout:300000},async t=>{
  const page=await browser(t), run=page.run;
  const text=sel=>run(`${UI}("${sel}").textContent`), hidden=sel=>run(`${UI}("${sel}").hidden`);
  const colour=()=>run(`getComputedStyle(${UI}("#quality")).color`);
  const sent=()=>run("bz.sent.splice(0)");
  const click=sel=>page.click(`${UI}('${sel}')`);
  const call=i=>`#calls [data-call="${i}"]`;

  await page.open(1280,720);
  assert.equal(await run("self.origin"),"null","sandboxed");
  await run("bz.p=bz.panel(); true");
  assert.equal(await text("#quality"),"Good · 38 ms");
  assert.equal(await colour(),"rgb(79, 233, 218)");
  // The round trip moves with no event: the badge still follows.
  await run("bz.p.net.status.rttMs=120; new Promise(r=>setTimeout(r,1400))");
  assert.equal(await text("#quality"),"Fair · 120 ms · 0.0% snapshot gaps · NAT off");
  assert.equal(await colour(),"rgb(255, 207, 107)");
  await run("Object.assign(bz.p.net.status,{rttMs:220,dropRate:.08}); bz.p.tell('onRoster'); true");
  assert.equal(await text("#quality"),"Poor · 220 ms · 8.0% snapshot gaps · NAT off");
  assert.equal(await colour(),"rgb(255, 123, 107)");
  await run("Object.assign(bz.p.net.status,{rttMs:38,dropRate:0}); bz.p.tell('onRoster'); true");

  assert.equal(await hidden("#mic"),true,"no badge without voice");
  await click("#voice"); await run(settle);
  assert.equal(await text("#mic"),"HOLD V · PTT");
  assert.match(await text("#quality"),/^Good · 38 ms · .+ · NAT /,"voice earns the detail");
  await page.key("KeyV","down"); assert.equal(await text("#mic"),"MIC LIVE","holding V");
  await page.key("KeyV","up"); assert.equal(await text("#mic"),"HOLD V · PTT");
  await click("#mode"); assert.equal(await text("#mic"),"MIC LIVE","open mic warns before anyone speaks");
  await run("bz.p.comms.voice.setSelfMuted(true); true"); assert.equal(await text("#mic"),"MUTED");
  await run("bz.p.comms.voice.setSelfMuted(false); true");
  await click("#deafen"); assert.equal(await text("#mic"),"DEAFENED");
  await click("#deafen");

  // Pills: one per speaker, kept from paint to paint so the bars run on.
  await run("bz.mic=.2; bz.p.talk(2,1); bz.p.talk(3,2); new Promise(r=>setTimeout(r,300))");
  const pills=()=>run(`[...bz.p.ui.querySelectorAll("#speakers .pill")].map(p=>p.textContent)`);
  assert.deepEqual((await pills()).sort(),["Kestrel","Rook_The_Unreasonably_Long_Name","You"]);
  assert.equal(await run(`getComputedStyle(${UI}(".wave span")).animationName`),"wave");
  assert.equal(await run(`(()=>{const first=${UI}("#speakers .pill");bz.p.tell("onRoster");return first===${UI}("#speakers .pill");})()`),true);
  await run("bz.p.talk(3,2,0); true");
  assert.equal((await pills()).length,2);

  // Callouts from the button, without opening the chat.
  assert.equal(await hidden("#calls"),true);
  await click("#callouts");
  assert.equal(await hidden("#calls"),false);
  assert.deepEqual(await run(`[...bz.p.ui.querySelectorAll("#calls button")].map(b=>b.textContent)`),CALLS);
  assert.ok(await run(`[...bz.p.ui.querySelectorAll("#calls button")].every(b=>b.getBoundingClientRect().height>=36)`));
  await click(call(2));
  assert.deepEqual(await sent(),[["Push",1]]);
  assert.equal(await hidden("#calls"),true,"one tap, then out of the way");
  await click("#callouts"); await page.key("Escape");
  assert.equal(await hidden("#calls"),true);

  // While typing the strip is part of the chat bar.
  await page.key("KeyT");
  assert.equal(await run("bz.p.comms.typing"),true);
  assert.equal(await hidden("#calls"),false);
  assert.equal(await hidden("#mic"),false,"the badge stays up while typing");
  await click(call(0));
  assert.deepEqual(await sent(),[["Enemy Spotted",1]]);
  assert.equal(await run("bz.p.comms.typing"),false);
  // A focused callout takes Enter itself: the half-written message is not sent.
  await page.key("KeyT"); await page.type("half a thought");
  await run(`${UI}('${call(4)}').focus(); true`); await page.key("Enter");
  assert.deepEqual(await sent(),[["Hold",1]]);
  // Enter and the Send button work with forms forbidden.
  await page.key("KeyT"); await page.type("hello"); await page.key("Enter");
  assert.deepEqual(await sent(),[["hello",0]]);
  await page.key("KeyT"); await page.type("again"); await click('button[type="submit"]');
  assert.deepEqual(await sent(),[["again",0]]);

  // No squad to tell in a free-for-all.
  await run("Object.assign(bz.p.net.welcome,{team:0,mode:'ffa'}); bz.p.tell('onWelcome'); true");
  await click("#callouts"); await click(call(5));
  assert.deepEqual(await sent(),[["Roger",0]]);
  // A spectator listens and calls nothing.
  await run("bz.p.net.welcome.playerId=0; bz.p.net.status.state='spectating'; bz.p.tell('onStatus',bz.p.net.status); true");
  assert.equal(await text("#mic"),"LISTEN ONLY");
  assert.equal(await hidden("#callouts"),true);
  await click("#voice");
  assert.equal(await hidden("#mic"),true);
  await run("bz.p.comms.destroy(); true");
  assert.equal(await run("bz.root.querySelectorAll('div').length"),0);
  assert.deepEqual(await run("bz.errors"),[]);

  // Phones: nothing runs off the side, and the callouts are a thumb high.
  for (const [width,height] of [[390,844],[320,568]]) {
    await page.open(width,height,{touch:true});
    await run("bz.p=bz.panel(); true");
    await run(`(async()=>{await bz.p.comms.voice.enableVoice(); bz.p.talk(2,1); bz.p.talk(3,2); ${UI}("#callouts").click();
      bz.p.tell("onChat",{senderTeam:1,senderName:"Kestrel",channel:1,text:"Two on the north stairs"});})()`);
    assert.equal(await text("#mic"),"HOLD MIC · PTT",width+" no key to name on a phone");
    const faults=()=>run(`(()=>{const out=[];for (const n of bz.p.ui.querySelectorAll("section,section *")) {const r=n.getBoundingClientRect();
      if (r.width && (r.left<-.5 || r.right>innerWidth+.5 || r.top<-.5 || r.bottom>innerHeight+.5)) out.push(n.id||n.textContent);}
      if (document.documentElement.scrollWidth>innerWidth) out.push("page scrolls sideways");return out;})()`);
    assert.deepEqual(await faults(),[],width+" panel");
    assert.ok(await run(`[...bz.p.ui.querySelectorAll("#calls button")].every(b=>b.getBoundingClientRect().height>=40 && b.scrollWidth<=b.clientWidth)`),width+" touch targets");
    if (width===390) await page.shot("comms-and-radio-mobile-390");
    await run("bz.p.comms.openChat(); true");
    assert.deepEqual(await faults(),[],width+" typing");
  }

  await page.open(1280,720,{calm:true});
  await run("bz.p=bz.panel(); true");
  await run(`(async()=>{await bz.p.comms.voice.enableVoice(); bz.p.talk(2,1);})()`);
  assert.equal(await run(`getComputedStyle(${UI}(".wave span")).animationName`),"none","still bars");
});

const OVERLAPS=`(()=>{const q=s=>[...bz.root.querySelectorAll(s)], box=n=>n.getBoundingClientRect();
  const shown=n=>!n.closest("[hidden]") && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden" && getComputedStyle(n).display!=="none";
  const meet=(a,b)=>a.right>b.left+.5 && b.right>a.left+.5 && a.bottom>b.top+.5 && b.bottom>a.top+.5, out=[];
  for (const mine of q(".bz-comms>*").filter(shown)) {const a=box(mine);
    if (a.left<-.5 || a.right>innerWidth+.5 || a.top<-.5 || a.bottom>innerHeight+.5) out.push(mine.className+" off screen");
    for (const s of [".bz-touch button",".vitals",".arsenal",".sweep",".ring-strip",".corner button",".match",".bz-buy",".bz-strip",".talk p",".talk [role=log]>div"])
      for (const n of q(s).filter(shown)) if (meet(a,box(n))) out.push(mine.className+" meets "+s+" "+(n.dataset.action??""));}
  if (document.documentElement.scrollWidth>innerWidth) out.push("page scrolls sideways");
  return out;})()`;
/** Whatever menu is open fits the screen, and nothing in it runs off the side. */
const MENU=`(()=>{const p=bz.root.querySelector(".match-tools section"), r=p.getBoundingClientRect(), out=[];
  if (r.left<-.5 || r.right>innerWidth+.5 || r.top<-.5 || r.bottom>innerHeight+.5) out.push("panel off screen "+[r.left,r.top,r.right,r.bottom].map(Math.round));
  if (p.scrollWidth>p.clientWidth+1) out.push("panel scrolls sideways "+p.scrollWidth+"/"+p.clientWidth);
  for (const n of p.querySelectorAll("button,.bz-key-row>*,.bz-voice-status")) if (n.scrollWidth>n.clientWidth+1) out.push("clipped "+n.textContent);
  if (document.documentElement.scrollWidth>innerWidth) out.push("page scrolls sideways");
  return out;})()`;

test("match tools: radio cards, squad audio, shortcuts and voice dock fit every screen",{skip:!chrome,timeout:300000},async t=>{
  const page=await browser(t), run=page.run;
  const $=s=>`bz.root.querySelector('${s}')`;
  const all=s=>run(`[...bz.root.querySelectorAll('${s}')].map(n=>n.textContent)`);
  const open=name=>run(`bz.g.tools.action("${name}",true); bz.g.step(); true`);
  const close=()=>page.click($(".bz-close"));
  const talk=`Object.assign(bz.g.voice.state,{enabled:true,speaking:true}); bz.g.voice.live=true; bz.g.voice.speakers.set(2,1).set(4,2); bz.g.step(); true`;

  for (const [width,height,touch] of [[1920,1080,false],[1280,720,false],[390,844,true],[320,568,true],[844,390,true]]) {
    const where=width+"x"+height;
    await page.open(width,height,{touch});
    await run(`bz.g=bz.game(${touch}); true`);
    assert.equal(await run(`${$(".bz-comms")}.hidden`),true,where+" no dock without voice");

    await run(talk);
    assert.deepEqual(await all(".bz-talker"),["You","Kestrel","Warden"],where);
    assert.equal(await run(`${$(".bz-mic-state")}.textContent`),"MIC LIVE",where);
    assert.deepEqual(await run(OVERLAPS),[],where+" dock");
    if (width===390) await page.shot("voice-dock-mobile-390");
    if (width===844) await page.shot("voice-dock-landscape-844");

    await open("radio");
    assert.deepEqual(await all(".bz-radio .bz-grid button span"),CALLS,where);
    assert.deepEqual(await all(".bz-radio .bz-grid kbd"),["1","2","3","4","5","6"],where);
    assert.deepEqual(await run(`[...bz.root.querySelectorAll(".bz-radio .bz-grid button")].map(b=>b.dataset.role+" "+!!b.querySelector("svg"))`),
      ["threat true","threat true","advance true","tactical true","tactical true","ack true"],where);
    assert.deepEqual(await run(MENU),[],where+" radio");
    assert.ok(await run(`[...bz.root.querySelectorAll(".bz-radio .bz-grid kbd")].every(k=>{const s=getComputedStyle(k),r=k.getBoundingClientRect();return s.paddingLeft==="0px" && s.paddingTop==="0px" && Math.abs(r.width-r.height)<1;})`),where+" square badges under the page's own kbd style");
    assert.ok(await run(`(()=>{const h=${$(".bz-radio h2")};return h.getBoundingClientRect().height<parseFloat(getComputedStyle(h).fontSize)*2.6 && h.scrollWidth<=h.clientWidth+1;})()`),where+" title in two lines at most");
    if (width===1920) await page.shot("tactical-radio-and-comms-desktop");
    if (width===390) await page.shot("radio-mobile-390");
    await page.key("Digit3");
    assert.deepEqual(await run("bz.sent.splice(0)"),["Push"],where+" key 3");
    await open("radio"); await page.click($(".bz-radio .bz-grid button:nth-child(6)"));
    assert.deepEqual(await run("bz.sent.splice(0)"),["Roger"],where+" tap");

    await run(`Object.assign(bz.g.voice.state,{speaking:false}); bz.g.voice.live=false; bz.g.step(); true`);
    await open("scoreboard");
    const status=()=>run(`bz.g.step(); ${$(".bz-voice-status")}.textContent`);
    assert.equal(await status(),"PUSH TO TALK · TEAM",where);
    assert.deepEqual(await run(`[...bz.root.querySelectorAll(".bz-peer")].map(r=>r.querySelector("button").textContent+" "+r.classList.contains("speaking"))`),
      ["Mute Kestrel true","Mute Rook_The_Unreasonably_Long_Name false"],where+" teammates only, with who is talking");
    assert.deepEqual(await run(MENU),[],where+" squad audio");
    assert.equal(await run(`getComputedStyle(${$(".bz-comms")}).display`),"none",where+" the dock is off the score table");
    if (width===1280) await page.shot("squad-audio-desktop");
    await run(`bz.g.voice.speakers.delete(2); bz.g.step(); true`);
    assert.equal(await run(`${$(".bz-peer")}.classList.contains("speaking")`),false,where+" stops talking");
    for (const [change,words] of [["state.channel=1","PUSH TO TALK · ALL"],["state.openMic=true","OPEN MIC · ALL"],["selfMuted=true","MIC MUTED"],
      ["state.deafened=true","DEAFENED"],["state.enabled=false","VOICE OFF"]]) {
      await run(`bz.g.voice.${change}; true`);
      assert.equal(await status(),words,where);
    }
    await close();
    await run("Object.assign(bz.g.voice.state,{enabled:true,deafened:false,openMic:false,channel:0}); bz.g.voice.selfMuted=false; bz.g.voice.speakers.clear(); bz.g.step(); true");
    assert.equal(await run(`getComputedStyle(${$(".bz-comms")}).display`),"grid",where+" and back with the match");

    await open("help");
    assert.deepEqual(await all(".bz-group h3"),["Combat","Tactical & Loadout","Squad & Comms"],where);
    assert.deepEqual(await all(".bz-key-row span"),["Fire","Aim Down Sights","Reload","Sprint","Jump","Crouch / Slide","Primary Weapon","Secondary Weapon",
      "Thermal Katana","Grenade / Utility","Switch Weapon","Operator Ability","Cycle Utility","Tactical Ping","Inspect Weapon","Tactical Radio",
      "Quick Loadout","All Chat","Team Chat","Push to Talk","Mute Mic","Deafen Audio","Scoreboard / Voice"],where);
    const keys=await all(".bz-key-row kbd");
    assert.ok(!keys.some(k=>/^(fire|ads|reload|sprint|primary|secondary|knife|frag|teamChat|chat|talk|mute|deafen|quick|scoreboard|radio|inspect)$/.test(k)),where+" code names: "+keys);
    if (!touch) assert.deepEqual(keys,["LMB","RMB","R","Shift","Space","Control","1","2","3","G","Q","E","X","Z","I","C","B","T","Y","V","M","N","Tab"],where);
    assert.deepEqual(await run(MENU),[],where+" shortcuts");
    if (width===1280) await page.shot("categorized-shortcuts-and-voice-desktop");
    await close();
    assert.equal(await run("bz.g.tools.busy"),false,where);
    assert.deepEqual(await run("bz.errors"),[],where);
  }

  await page.open(1280,720);
  await run("bz.g=bz.game(false); true");
  // A controller has no button for some actions: a dash, not the code name.
  await run(`bz.g.input.active("gamepad",true,"xbox"); true`);
  await open("help");
  assert.ok((await all(".bz-key-row kbd")).includes("—"));
  assert.ok(!(await all(".bz-key-row kbd")).includes("teamChat"));
  await close();
  // Alone with bots the mixer says so.
  await run(`bz.g.list.splice(1,2); bz.g.voice.state.enabled=true; true`);
  await open("scoreboard");
  assert.equal(await run(`${$(".bz-empty")}.textContent`),"No human squadmates in this room yet");
  await close();
  // Each state of the dock, and one shared style sheet however often the tools mount.
  const dock=async change=>{await run(`bz.g.voice.${change}; bz.g.step(); true`); return run(`${$(".bz-mic-state")}.textContent`);};
  assert.equal(await dock("live=false"),"HOLD VIEW+LB · PTT","the keys of the device in hand");
  assert.equal(await dock("selfMuted=true"),"MUTED");
  assert.equal(await run(`${$(".bz-mic")}.hidden`),true,"no level while muted");
  assert.equal(await dock("state.listenOnly=true"),"LISTEN ONLY");
  assert.equal(await dock("state.deafened=true"),"DEAFENED");
  await run("bz.g.tools.dispose(); true");
  assert.equal(await run(`${$(".match-tools")}`),null,"disposed");
  await run("bz.g.make(); bz.g.make(); true");
  assert.equal(await run(`document.querySelectorAll("style[data-bz-tools]").length`),1);

  await page.open(1280,720,{calm:true});
  await run("bz.g=bz.game(false); true"); await run(talk);
  assert.equal(await run(`getComputedStyle(${$(".bz-wave span")}).animationName`),"none");
  assert.equal(await run(`getComputedStyle(${$(".bz-mic-state")},"::before").animationName`),"none");
});
