// Wave 32B: one-tap callouts in the chat drawer, and a controller that finds its way
// from the lobby through the match to the results and back.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from "node:fs";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {build} from "vite";
import {QUICK_CALLOUTS} from "../src/games/blockzero/hud.js";
import {padLabel} from "../src/games/blockzero/input.js";

const WORDS=["Enemy Spotted","Need Backup","Push","Fall Back","Hold","Roger"];
const source=name=>readFileSync(new URL("../src/games/blockzero/"+name, import.meta.url),"utf8");

test("callouts: the six canonical words, in order, and each one marks the radar on a team call",()=>{
  assert.deepEqual(QUICK_CALLOUTS.map(c=>c[0]),WORDS);
  assert.deepEqual(QUICK_CALLOUTS.map(c=>c[1]),["Enemy","Backup","Push","Fall Back","Hold","Roger"]);
  assert.deepEqual(QUICK_CALLOUTS.map(c=>c[2]),["threat","threat","advance","tactical","tactical","ack"]);
  const radar=new RegExp(source("live.js").match(/m\.channel===1 && \/(\^\([^/]+\)\$)\/\.test/)[1]);
  for (const words of WORDS) assert.match(words,radar);
});

test("glyphs: the directional pad has a label in every family, whatever the layout",()=>{
  for (const family of ["xbox","ps","switch","pad"]) for (const padLayout of ["default","tactical","bumper"])
    assert.deepEqual(padLabel("dpad",{padLayout},family),{kind:"pad",text:"✚",icon:family+"-dpad",face:null,family});
});

// The real drawer, lobby and results in a real browser, on the processor -------------
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const flags=["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  "--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking","--disable-extensions","--mute-audio"];
const font=readFileSync(new URL("../public/blockzero/display.woff2", import.meta.url)).toString("base64");
// The app's own stylesheet is part of every page the game is on, key caps included.
const site=readFileSync(new URL("../src/style.css", import.meta.url),"utf8");
// The shell around a hosted game: its top bar stands over the game's own corner.
const shell=readFileSync(new URL("../src/play.css", import.meta.url),"utf8");
const PADS={xbox:"Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",ps:"DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",pad:"Generic USB Joystick"};
const entry=`
  import {PerspectiveCamera} from "three";
  import {createHud} from "/src/games/blockzero/hud.js";
  import {createInput} from "/src/games/blockzero/input.js";
  import {createLobby} from "/src/games/blockzero/lobby.js";
  import {createLive} from "/src/games/blockzero/live.js";
  import {createMatch, BTN} from "/src/games/blockzero/sim.js";
  import {createProfile} from "/src/games/blockzero/profile.js";
  import {mapWorld} from "/src/games/blockzero/maps/registry.js";
  const PADS=${JSON.stringify(PADS)};
  const root=document.querySelector("main"), errors=[];
  addEventListener("error",e=>errors.push(String(e.message))); addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));
  const q=s=>[...root.querySelectorAll(s)], $=s=>root.querySelector(s);
  const box=n=>n.getBoundingClientRect(), shown=n=>!!n && !n.closest("[hidden]") && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(a,b)=>{const p=box(a), r=box(b); return p.right>r.left+.5 && r.right>p.left+.5 && p.bottom>r.top+.5 && r.bottom>p.top+.5;};
  const inside=n=>{const r=box(n); return r.left>=-.5 && r.right<=innerWidth+.5 && r.top>=-.5 && r.bottom<=innerHeight+.5;};
  const at=n=>{const r=box(typeof n==="string"?$(n):n); return {x:r.left+r.width/2,y:r.top+r.height/2};};
  const sideways=(...list)=>[document.documentElement,root,...list.flatMap(q)].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>(n.className||n.tagName)+" "+n.scrollWidth+">"+n.clientWidth);
  const frames=(n=3)=>new Promise(done=>{const step=()=>n--?requestAnimationFrame(step):done(); step();});

  // A controller that is only as real as the test needs.
  const pads=[]; Object.defineProperty(navigator,"getGamepads",{value:()=>pads,configurable:true});
  const plug=family=>{pads.length=0; pads[0]={id:PADS[family],connected:true,index:0,mapping:"standard",axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))}; return pads[0];};
  const press=(i,down=true)=>{pads[0].buttons[i]={pressed:down,value:+down};};
  const tap=async i=>{press(i); await frames(); press(i,false); await frames();};

  /** The game as player.js hosts it: in a stage, under a bar with its own Report and Pause. */
  function hosted(touch) {
    const style=document.createElement("style"); style.textContent=${JSON.stringify(shell)}; document.head.append(style);
    const stage=document.createElement("div"); stage.className="stage"; stage.dataset.mode="play"; stage.dataset.live="match";
    stage.innerHTML='<div class="hudtop"><a class="round" href="#">Back</a><div class="tools"><button class="round" type="button" id="report-issue">!</button><button class="round" type="button" id="pause">II</button></div></div>';
    root.append(stage); return game(touch,{into:stage});
  }

  function game(touch,{ffa=false,into=root}={}) {
    const canvas=document.createElement("canvas"); canvas.style.cssText="position:absolute;inset:0;width:100%;height:100%"; into.append(canvas); let hud;
    const said=[], typed=[], keys=[]; let left=0, again=0;
    const data=createProfile({storage:{getItem:()=>null,setItem() {}}}).data;
    const input=createInput({element:canvas,settings:data.settings,initialDevice:touch?"touch":"kbm",onDevice:k=>hud?.device(k)});
    hud=createHud(into,{label:input.label,touch,on:{cue() {},say:(words,team)=>said.push([words,team]),typing:v=>{typed.push(v); if (v) input.clear();},leave:()=>left++,again:()=>again++,pick() {}}});
    hud.show(true); hud.device(input.device);
    const ranking=Array.from({length:12},(_,i)=>({id:i+1,team:+(i>5),name:i?"Bento-"+(i+1):"Player",kills:21-i,deaths:6+i,assists:7,score:2860-i*200,heads:9,best:7,bot:i>0}));
    const view={alive:true,hp:100,team:0,me:1,mode:ffa?"ffa":"tdm",ffa,time:0,matchTime:300,score:[72,61],goal:75,ranking,weapon:{id:"bx14",mag:24,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0,online:true};
    const talk=$(".talk"), form=talk.querySelector("form"), field=form.querySelector("input"), calls=talk.querySelector(".calls");
    const g={hud,input,view,said,typed,keys,canvas,talk,form,field,calls,
      step:(t=.05)=>hud.update(view,t),
      /** Where the drawer stands: the line, the calls, the marker and the focus. */
      state:()=>({open:!form.hidden,calls:!calls.hidden,marked:talk.classList.contains("open"),focus:talk.contains(document.activeElement),picked:calls.querySelectorAll(".picked,[aria-current]").length}),
      call:words=>calls.querySelector('[data-call="'+words+'"]'),
      channel:()=>form.firstElementChild.textContent,
      /** What the match would get from the controls on this frame. */
      buttons:()=>input.sample(1/60).buttons,
      /** One frame of a match as live.js orders it: the controls first, then the HUD. */
      frame() {const b=input.sample(1/60).buttons; hud.update(view,1/60); return b;},
      result() {hud.event({type:"end",winner:0}); view.end={winner:0,xp:3610,next:6,progress:.7,editable:true,maxPlayers:12,plan:{map:"depot",mode:"tdm",difficulty:"standard",swap:false}}; g.step(.2);},
      left:()=>left, again:()=>again,
      dispose() {input.dispose(); hud.dispose(); canvas.remove();}};
    addEventListener("keydown",e=>keys.push(e.code||e.key)); g.step(); return g;
  }

  function menu() {
    const data=createProfile({storage:{getItem:()=>null,setItem() {}}}).data;
    const lobby=createLobby(root,{profile:data,looks:[{id:0,name:"Nova",role:"Medic",bio:""}],maps:[{id:"testsite",name:"Test Site"}],on:{preview() {},stick() {},change() {},play() {},device() {}}});
    lobby.open(); lobby.update({user:{handle:"bento_player",displayName:"Bento Player"},sync:"Synced"});
    return lobby;
  }
  /** The controller's legend as it reads now, and everything wrong with where it stands. */
  function legend() {
    const bar=$(".lobby .pad-legend"), out={shown:shown(bar),entries:[],faces:[],faults:[]};
    if (!out.shown) return out;
    for (const span of bar.children) {
      if (!shown(span)) continue;
      out.entries.push(span.textContent.replace(/\\s+/g," ").trim());
      for (const k of span.querySelectorAll("kbd")) { out.faces.push(k.textContent); if (!k.textContent || !shown(k)) out.faults.push("an empty badge in "+span.textContent); }
      if (!inside(span)) out.faults.push("off screen: "+span.textContent);
      if (span.scrollWidth>span.clientWidth+1) out.faults.push("clipped: "+span.textContent);
      for (const other of bar.children) if (other!==span && shown(other) && meet(span,other)) out.faults.push("on top of each other: "+span.textContent+" / "+other.textContent);
    }
    for (const n of q(".lobby button,.lobby select,.lobby input").filter(shown)) {
      // The part that is seen: what has scrolled out of its own list is nowhere.
      let {left,top,right,bottom}=box(n);
      for (let p=n.parentElement;p;p=p.parentElement) if (getComputedStyle(p).overflow!=="visible") { const c=box(p); left=Math.max(left,c.left); top=Math.max(top,c.top); right=Math.min(right,c.right); bottom=Math.min(bottom,c.bottom); }
      // Where the two meet, the legend must not be the one on top. Behind a dialog it covers nothing.
      const r=box(bar), x=[Math.max(left,r.left),Math.min(right,r.right)], y=[Math.max(top,r.top),Math.min(bottom,r.bottom)];
      if (right>left && bottom>top && x[1]-x[0]>.5 && y[1]-y[0]>.5 && bar.contains(document.elementFromPoint((x[0]+x[1])/2,(y[0]+y[1])/2))) out.faults.push("covers "+n.textContent.slice(0,30));
    }
    out.faults.push(...sideways(".lobby",".lobby .pad-legend"));
    return out;
  }

  /** A match of the game itself, over a line that only records what goes into it. */
  async function live() {
    const profile=createProfile({storage:{getItem:()=>null,setItem() {}}}), world=mapWorld("neorebirth"), sent=[], typed=[];
    const nothing=new Proxy(function(){},{get:(f,k)=>k===Symbol.toPrimitive?()=>0:k==="then"?undefined:nothing,apply:()=>undefined,set:()=>true});
    const spot={x:0,y:30,z:0}, theatre={lobby:true,post:null,world,viewer:0,pov:0,weather:null,ear:{...spot,yaw:0,pitch:0,indoor:0},hands:{inspect() {},scene:{}},map:nothing,
      configure() {},showHero:async()=>false,warm:async()=>{},actors:new Map(),fx:nothing,project:()=>null,attach(m,id) {this.match=m; this.viewer=this.pov=id;},capture() {},react:()=>[],refresh() {},outfit() {},render() {},focus() {}};
    let comms=null;
    const sound=new Proxy({},{get:(o,k)=>()=>{}}), canvas=root.appendChild(document.createElement("canvas"));
    const host={root,canvas,stage:{resize() {},draw() {},camera:new PerspectiveCamera()},profile,sound,theatre:()=>theatre,useMap:async()=>{},account:null,
      netplay:async()=>{ const match=createMatch({world,mode:"tdm",passive:true,roster:[0,0,1].map((team,id)=>({id,team,bot:false,loadout:{primary:"bx14"}}))}); match.directoryMode="tdm";
        return {match,id:0,step() {},close() {},loadout() {},link:{sendChat:(words,channel)=>sent.push([words,channel]),setTyping:v=>typed.push(v),subscribeComms:handlers=>{comms=handlers;}}}; }};
    const game=createLive(host), run=(n=3)=>{for (let i=0;i<n;i++) game.frame(1/60);};
    game.open("home"); await game.connect({mode:"tdm",map:"neorebirth",room:"x"}); run();
    return {game,run,sent,typed,canvas,state:()=>game.state,hear:m=>{comms.onChat(m); run();},
      key(code) {for (const type of ["keydown","keyup"]) (document.activeElement??document.body).dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1).toLowerCase(),bubbles:true,cancelable:true})); run();},
      drawer:()=>({open:!$(".talk form").hidden,calls:!$(".talk .calls").hidden,channel:$(".talk form b").textContent}),
      log:()=>[...$(".talk [role=log]").children].map(n=>n.textContent)};
  }

  const font=new FontFace("Block Zero","url(data:font/woff2;base64,${font})");
  font.load().then(f=>{document.fonts.add(f); window.bz={game,hosted,menu,legend,live,root,errors,q,$,box,shown,meet,inside,at,sideways,frames,plug,press,tap,pads,BTN};});`;

let bundle;
const bundled=()=>bundle??=build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
  plugins:[{name:"w32b",resolveId:id=>id.endsWith("w32b-entry")?"\0w32b-entry":null,load:id=>id==="\0w32b-entry"?entry:null}],
  build:{write:false,rollupOptions:{output:{inlineDynamicImports:true}},lib:{entry:"w32b-entry",formats:["iife"],name:"W32b"}}}).then(([{output}])=>output.find(c=>c.isEntry).code);

async function browser(t) {
  const code=await bundled();
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${site}html,body{margin:0;height:100%;overflow:hidden;background:#1b2d38}body>main{position:absolute;inset:0;overflow:hidden}</style><main></main><script>${code.replaceAll("</script","<\\/script")}</script>`;
  const server=createServer((_,res)=>res.writeHead(200,{"content-type":"text/html; charset=utf-8"}).end(html)); await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const home=join(homedir(),".cache","botbento-scratch"); mkdirSync(home,{recursive:true}); const dir=mkdtempSync(join(home,"bz-32b-")), later=ms=>new Promise(done=>setTimeout(done,ms));
  const child=spawn(chrome,[...flags,"--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],{stdio:"ignore",env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let socket,send,port,ids=0; const waiting=new Map(), said=[];
  t.after(async()=>{
    const gone=new Promise(done=>child.exitCode===null?child.once("exit",done):done());
    await Promise.race([send?.("Browser.close").then(()=>gone,()=>{}),later(5000)]);
    child.kill(); await gone; socket?.close(); server.closeAllConnections(); server.close(); rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  });
  for (let i=0;i<200 && !port;i++) {await later(100); try {port=readFileSync(join(dir,"DevToolsActivePort"),"utf8").split("\n")[0];} catch {}}
  socket=new WebSocket((await (await fetch("http://127.0.0.1:"+port+"/json/list")).json()).find(x=>x.type==="page").webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done; socket.onerror=fail;});
  socket.onmessage=({data})=>{const m=JSON.parse(data), job=waiting.get(m.id);
    if (m.method==="Runtime.consoleAPICalled") said.push(m.params.args.map(a=>a.value??a.description).join(" ").slice(0,300));
    if (!job) return; waiting.delete(m.id); m.error?job[1](Error(m.error.message)):job[0](m.result);};
  send=(method,params={})=>new Promise((done,fail)=>{waiting.set(++ids,[done,fail]); socket.send(JSON.stringify({id:ids,method,params}));});
  await send("Runtime.enable");
  async function run(expression) {
    let timer; const {result,exceptionDetails}=await Promise.race([send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true}),
      new Promise((_,fail)=>{timer=setTimeout(fail,30000,Error("no answer from "+expression.slice(0,200)+" "+said.join(" | ")));})]).finally(()=>clearTimeout(timer));
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text); return result.value;
  }
  let fingers=false;
  return {run,async open(width,height,{touch=false}={}) {
      fingers=touch;
      await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:touch}); await send("Emulation.setTouchEmulationEnabled",{enabled:touch});
      await send("Page.navigate",{url:"http://127.0.0.1:"+server.address().port+"/?"+Math.random()});
      for (let i=0;i<150;i++) {await later(100); if (await run("!!window.bz && document.readyState==='complete'").catch(()=>false)) return;} throw Error("page did not load");
    },
    /** A finger or a mouse button on an element, as the browser itself delivers it. */
    async click(expression) {
      const {x,y}=await run(`bz.at(${expression})`);
      if (fingers) { await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]}); await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]}); }
      else for (const type of ["mousePressed","mouseReleased"]) await send("Input.dispatchMouseEvent",{type,x,y,button:"left",clickCount:1});
      await run("bz.frames()");
    },
    async key(key,code=key,text,vk=0) {
      await send("Input.dispatchKeyEvent",{type:text?"keyDown":"rawKeyDown",key,code,text,windowsVirtualKeyCode:vk});
      await send("Input.dispatchKeyEvent",{type:"keyUp",key,code,windowsVirtualKeyCode:vk});
      await run("bz.frames()");
    }};
}
const SIZES=[[1920,1080,false],[1280,720,false],[390,844,true],[320,568,true],[844,390,true]];
const CLOSED={open:false,calls:false,marked:false,focus:false,picked:0}, OPEN={open:true,calls:true,marked:true,focus:true,picked:0};
const opts={skip:!chrome,timeout:240000};

test("drawer: every call, on both channels, by mouse and by finger, says its words and closes clean",opts,async t=>{
  const page=await browser(t), {run,click}=page;
  for (const [width,height,touch] of [[1280,720,false],[390,844,true]]) {
    await page.open(width,height,{touch}); await run(`bz.g=bz.game(${touch}); true`);
    assert.deepEqual(await run("bz.g.state()"),CLOSED,"closed to begin with");
    for (const team of [true,false]) for (const words of WORDS) {
      const where=width+" "+words+(team?" team":" all");
      await run(`bz.g.said.length=bz.g.typed.length=0; bz.g.hud.type(true,${team}); true`); assert.deepEqual(await run("bz.g.state()"),OPEN,where);
      await click(`bz.g.call(${JSON.stringify(words)})`);
      assert.deepEqual(await run("bz.g.said"),[[words,team]],where); assert.deepEqual(await run("bz.g.typed"),[true,false],where);
      assert.deepEqual(await run("bz.g.state()"),CLOSED,where);
      assert.equal(await run("bz.g.buttons() & bz.BTN.fire"),0,where+" fired");
    }
    assert.equal(await run(`bz.q(".talk form button, .talk .calls button:not([type=button])").length`),0,"no button submits a form");
    assert.deepEqual(await run("bz.errors"),[],width+"");
  }
});

test("drawer: the chat button toggles it, opens on the team until the player chooses, and FFA has one channel",opts,async t=>{
  const page=await browser(t), {run,click}=page, chat=`bz.$('[data-tool="chat"]')`, channel=()=>run("bz.g.channel()");
  await page.open(390,844,{touch:true}); await run("bz.g=bz.game(true); true");
  await click(chat); assert.deepEqual(await run("bz.g.state()"),OPEN); assert.equal(await channel(),"Team");
  await click(chat); assert.deepEqual(await run("bz.g.state()"),CLOSED,"the same button puts it away"); assert.deepEqual(await run("bz.g.typed"),[true,false]);
  await click(chat); await click(`bz.$(".talk form b")`); assert.equal(await channel(),"All"); assert.deepEqual(await run("bz.g.state()"),OPEN);
  await click(`bz.g.call("Push")`); await click(chat); assert.equal(await channel(),"All","the player's own choice stands");
  await click(`bz.$(".talk form b")`); await click(`bz.g.call("Hold")`);
  assert.deepEqual(await run("bz.g.said"),[["Push",false],["Hold",true]]);
  // A call the keyboard or the match opened on All does not become the finger's choice.
  await run("bz.g.hud.type(true,false); bz.g.hud.type(false); true"); await click(chat); assert.equal(await channel(),"Team");

  await page.open(390,844,{touch:true}); await run("bz.g=bz.game(true,{ffa:true}); true");
  await click(chat); assert.equal(await channel(),"All"); await click(`bz.g.call("Need Backup")`);
  await run("bz.g.hud.type(true,true); true"); assert.equal(await channel(),"All"); await click(`bz.g.call("Enemy Spotted")`);
  assert.deepEqual(await run("bz.g.said"),[["Need Backup",false],["Enemy Spotted",false]]);
});

test("drawer: the keyboard reaches every call, and no key of it moves the player",opts,async t=>{
  const page=await browser(t), {run,key}=page, picked=()=>run(`bz.g.calls.querySelector(".picked")?.dataset.call ?? null`);
  const enter=()=>key("Enter","Enter","\r",13), down=()=>key("ArrowDown","ArrowDown",undefined,40), up=()=>key("ArrowUp","ArrowUp",undefined,38);
  await page.open(1280,720); await run("bz.g=bz.game(false); true");
  for (const [i,words] of WORDS.entries()) {
    await run("bz.g.said.length=0; bz.g.hud.type(true,true); true");
    for (let n=0;n<=i;n++) await down(); assert.equal(await picked(),words);
    assert.equal(await run(`bz.g.calls.querySelector("[aria-current]").dataset.call`),words);
    await enter(); assert.deepEqual(await run("bz.g.said"),[[words,true]]); assert.deepEqual(await run("bz.g.state()"),CLOSED);
  }
  // Up goes round the other way, and past the end there is the empty line again.
  await run("bz.g.said.length=0; bz.g.hud.type(true,false); true"); await up(); assert.equal(await picked(),"Roger"); await down(); assert.equal(await picked(),null);
  await down(); await key("a","KeyA","a",65); assert.equal(await picked(),null,"typing drops the pick");
  await down(); assert.equal(await picked(),null,"a line with words on it keeps its arrows"); await enter(); assert.deepEqual(await run("bz.g.said"),[["a",false]]);
  // An empty line sends nothing, and Escape keeps what was not sent.
  await run("bz.g.said.length=0; bz.g.hud.type(true,true); true"); await enter(); assert.deepEqual(await run("bz.g.state()"),CLOSED);
  await run("bz.g.hud.type(true,true); true"); await down(); await key("Escape","Escape",undefined,27); assert.deepEqual(await run("bz.g.state()"),CLOSED); assert.deepEqual(await run("bz.g.said"),[]);
  // Tab is the channel on the line. From a focused call, Space and Enter press it.
  for (const [name,code,text,vk] of [[" ","Space"," ",32],["Enter","Enter","\r",13]]) {
    await run(`bz.g.said.length=bz.g.keys.length=0; bz.g.hud.type(true,true); bz.g.call("Fall Back").focus(); true`);
    assert.deepEqual(await run("bz.g.state()"),OPEN,"the focus may move inside the drawer");
    await key(name,code,text,vk); assert.deepEqual(await run("bz.g.said"),[["Fall Back",true]],code); assert.deepEqual(await run("bz.g.state()"),CLOSED);
    assert.deepEqual(await run("bz.g.keys"),[],code+" stayed in the drawer");
  }
  await run(`bz.g.hud.type(true,true); bz.g.call("Hold").focus(); true`); await key("Escape","Escape",undefined,27); assert.deepEqual(await run("bz.g.state()"),CLOSED);
  // Focus that leaves the drawer closes it.
  await run(`const b=document.createElement("button"); b.id="away"; bz.root.append(b); bz.g.hud.type(true,true); b.focus(); true`); assert.deepEqual(await run("bz.g.state()"),CLOSED);
  assert.deepEqual(await run("bz.errors"),[]);
});

test("drawer: a new round, a cleared match and a hidden HUD leave nothing of it behind",opts,async t=>{
  const page=await browser(t), {run}=page;
  for (const [width,height,touch] of [[1280,720,false],[390,844,true]]) {
    await page.open(width,height,{touch}); await run(`bz.g=bz.game(${touch}); true`);
    for (const reset of ["bz.g.hud.round()","bz.g.hud.clearBanners()","bz.g.hud.show(false); bz.g.hud.show(true)"]) {
      await run(`bz.g.typed.length=bz.g.said.length=0; bz.g.hud.type(true,true); bz.g.field.value="half a line"; bz.g.field.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true})); bz.g.call("Push").classList.add("picked"); true`);
      await run(reset+"; true"); await run("bz.frames()");
      assert.deepEqual(await run("bz.g.state()"),{...CLOSED,picked:await run("bz.g.calls.querySelectorAll('.picked').length")},reset);
      assert.deepEqual(await run("bz.g.typed"),[true,false],reset+" the room hears that typing stopped"); assert.deepEqual(await run("bz.g.said"),[],reset);
      await run("bz.g.hud.type(true,true); true"); assert.deepEqual(await run("bz.g.state()"),OPEN,reset); assert.equal(await run("bz.g.field.value"),""); await run("bz.g.hud.type(false); true");
      // Again while closed: nothing to say about it.
      await run(`bz.g.typed.length=0; ${reset}; true`); assert.deepEqual(await run("bz.g.typed"),[],reset);
    }
  }
});

test("controller: B closes the drawer and nothing in it reaches the match",opts,async t=>{
  const page=await browser(t), {run,click}=page, state=()=>run("bz.g.state()"), buttons=()=>run("bz.g.buttons()");
  const press=(i,down=true)=>run(`bz.press(${i},${down}); bz.g.frame()`);
  for (const family of ["xbox","ps","pad"]) {
    await page.open(1280,720); await run(`bz.plug("${family}"); bz.g=bz.game(false); bz.g.buttons(); true`);
    const BTN=await run("bz.BTN");
    assert.equal(await press(7)&BTN.fire,BTN.fire,family+" the trigger fires"); await press(7,false);
    // B held while the drawer opens is not a press of B.
    await press(1); await run("bz.g.hud.type(true,true); true"); await press(1); assert.deepEqual(await state(),OPEN,family+" a held button closes nothing"); await press(1,false);
    assert.equal(await press(7),0,family+" nothing fires with the drawer focused"); await press(7,false);
    assert.equal(await press(1)&BTN.crouch,0); assert.deepEqual(await state(),CLOSED,family+" B");
    for (let i=0;i<3;i++) assert.equal(await press(1)&BTN.crouch,0,family+" the same B is no crouch");
    await press(1,false); assert.equal(await press(1)&BTN.crouch,BTN.crouch,family+" the next one is"); await press(1,false);
    // Over the results B closes the drawer first, and only then leaves.
    await run("bz.g.result(); bz.g.hud.type(true,true); true"); assert.equal(await run(`bz.shown(bz.g.calls)`),false,"no calls over the score table");
    await run(`bz.g.hud.resultsKey("Escape")`); assert.deepEqual(await state(),CLOSED); assert.equal(await run("bz.g.left()"),0);
    await run(`bz.g.hud.resultsKey("Escape")`); assert.equal(await run("bz.g.left()"),1);
  }
  // A click that puts the drawer away is no shot. The next one is.
  await page.open(1280,720); await run("bz.g=bz.game(false); bz.g.buttons(); bz.g.hud.type(true,true); true");
  await click("bz.g.canvas"); assert.deepEqual(await state(),CLOSED); assert.equal(await run("bz.g.buttons() & bz.BTN.fire"),0);
  const {x,y}=await run("bz.at(bz.g.canvas)");
  await run(`bz.g.canvas.dispatchEvent(new MouseEvent("mousedown",{button:0,clientX:${x},clientY:${y},bubbles:true,cancelable:true})); true`);
  assert.equal(await run("bz.g.input.locked || bz.g.input.dragAim ? bz.g.buttons() & bz.BTN.fire : bz.BTN.fire"),await run("bz.BTN.fire"));
});

test("drawer: in a match, T and Y open it and a team call goes to the room on the team channel",opts,async t=>{
  const page=await browser(t), {run,click}=page;
  for (const [width,height,touch] of [[1280,720,false],[390,844,true]]) {
    await page.open(width,height,{touch}); await run("bz.live().then(l=>{bz.l=l;})"); assert.equal(await run("bz.l.state()"),"match");
    for (const [code,channel,name] of [["KeyY",1,"Team"],["KeyT",0,"All"]]) for (const words of WORDS) {
      await run(`bz.l.sent.length=bz.l.typed.length=0; bz.l.key("${code}"); true`); assert.deepEqual(await run("bz.l.drawer()"),{open:true,calls:true,channel:name},code);
      await click(`bz.$('.talk [data-call="${words}"]')`); await run("bz.l.run(); true");
      assert.deepEqual(await run("bz.l.sent"),[[words,channel]],width+" "+code); assert.deepEqual(await run("bz.l.typed"),[true,false]); assert.equal((await run("bz.l.drawer()")).open,false);
      assert.equal(await run("bz.l.state()"),"match","and the match goes on");
    }
    // The room's echo of a team call lands in the log, where the radar mark comes from.
    await run(`bz.l.hear({channel:1,text:"Enemy Spotted",senderId:1,senderName:"Bento-2"}); true`);
    assert.equal(await run("bz.l.log().at(-1)"),"Team · Bento-2 Enemy Spotted");
    assert.deepEqual(await run("bz.errors"),[]);
    // A page with a match running asks before it is left.
    await run("bz.l.game.close(); bz.l.game.dispose(); true");
  }
});

test("drawer: at every size the six calls are whole, large enough and clear of the controls",opts,async t=>{
  const page=await browser(t), {run}=page;
  for (const [width,height,touch] of SIZES) {
    const where=width+"x"+height; await page.open(width,height,{touch}); await run(`bz.g=bz.game(${touch}); true`);
    await run(`for (let i=0;i<6;i++) bz.g.hud.said({name:"Rook_The_Unreasonably_Long_Name",text:"Two of them are coming round the back of the depot right now",side:"#4fe9da",team:true}); bz.g.hud.type(true,true); bz.g.step(); true`);
    assert.deepEqual(await run(`(()=>{const out=[], calls=[...bz.g.calls.children], min=${touch?40:36};
      for (const b of calls) { if (!bz.shown(b) || !bz.inside(b)) out.push("off screen "+b.textContent); if (b.scrollWidth>b.clientWidth+1) out.push("cut "+b.textContent);
        if (bz.box(b).height<min-.5 || bz.box(b).width<44) out.push("small "+b.textContent+" "+bz.box(b).width+"x"+bz.box(b).height);
        const c=bz.at(b); if (!b.contains(document.elementFromPoint(c.x,c.y))) out.push("covered "+b.textContent); }
      for (const a of calls) for (const b of calls) if (a!==b && bz.meet(a,b)) out.push("overlap "+a.textContent+" "+b.textContent);
      for (const b of calls) { const words=document.createRange(); words.selectNodeContents(b); const w=words.getBoundingClientRect(), r=bz.box(b); if (Math.abs((w.left+w.right)-(r.left+r.right))>3) out.push("off centre "+b.textContent); }
      for (const n of [...bz.q(".bz-touch button[data-action],.corner button")].filter(bz.shown)) { if (bz.meet(bz.g.talk,n)) out.push("over "+(n.dataset.action||n.dataset.tool)); }
      return [...out,...bz.sideways(".talk",".talk form",".talk .calls")];})()`),[],where);
    assert.equal(await run(`new Set([...bz.g.calls.children].map(b=>Math.round(bz.box(b).top))).size`),width<600?2:1,where+" rows");
    // The colours tell the kinds apart.
    const tones=await run(`[...bz.g.calls.children].map(b=>getComputedStyle(b).borderBottomColor)`);
    assert.equal(tones[0],tones[1]); assert.equal(tones[3],tones[4]); assert.equal(new Set(tones).size,4,where+" "+tones);
  }
});

test("hosted: the Arcade's own buttons cover neither Chat, the drawer nor the result",opts,async t=>{
  const page=await browser(t), {run,click}=page, chat=`bz.$('[data-tool="chat"]')`;
  for (const [width,height,touch] of SIZES.filter(s=>s[2])) {
    const where=width+"x"+height; await page.open(width,height,{touch}); await run("bz.g=bz.hosted(true); true");
    // What a match shows in that corner: a kill, and the line to the room.
    await run(`Object.assign(bz.g.view,{ping:240,loss:4}); bz.g.hud.event({type:"kill",id:2,target:9,weapon:"bx14"}); bz.g.step(); true`);
    const onTop=()=>run(`(()=>{const b=${chat}, p=bz.at(b); return bz.shown(b) && bz.inside(b) && b.contains(document.elementFromPoint(p.x,p.y));})()`);
    assert.equal(await onTop(),true,where+" Chat is under something");
    assert.equal(await run(`bz.shown(bz.$('.corner [data-tool="pause"]'))`),false,where+" one Pause is enough");
    const apart=()=>run(`(()=>{const out=[], shell=[bz.$("#report-issue"),bz.$("#pause")];
      for (const s of shell) for (const [name,n] of [["chat",${chat}],["net",bz.$(".hud .net")],["feed",bz.$(".hud .feed")],["drawer",bz.g.talk]]) if (bz.shown(n) && bz.meet(s,n)) out.push(name+" under "+s.id);
      for (const s of [".hud .net",".hud .feed>*",".talk form",".talk .calls"]) for (const n of bz.q(s)) if (bz.shown(n) && bz.meet(n,${chat})) out.push(s+" meets Chat");
      return out;})()`);
    assert.deepEqual(await apart(),[],where);
    await click(chat); assert.deepEqual(await run("bz.g.state()"),OPEN,where+" a finger opens it"); assert.deepEqual(await apart(),[],where+" open");
    // Nothing of the fight lies over the drawer, nor the drawer over health, ammunition or the thumb's controls.
    await run("bz.g.step(); true");
    assert.deepEqual(await run(`[".hud .vitals",".hud .arsenal",".bz-touch button[data-action]"].flatMap(s=>bz.q(s).filter(bz.shown).filter(n=>bz.meet(n,bz.g.form)||bz.meet(n,bz.g.calls)).map(n=>n.dataset.action||n.className))`),[],where+" drawer");
    await click(`bz.g.call("Roger")`); assert.deepEqual(await run("bz.g.said"),[["Roger",true]],where);
    await run("bz.g.result(); bz.frames()");
    // By finger, and with a controller in the hands of the same phone.
    for (const device of ["touch","gamepad"]) {
      await run(`bz.g.hud.device("${device}"); bz.frames()`);
      assert.deepEqual(await run(`[".results h2",".results header p",".results .earned",".ribbon"].flatMap(s=>bz.q(s).filter(bz.shown)).filter(n=>bz.meet(n,bz.$("#report-issue"))||bz.meet(n,bz.$("#pause"))).map(n=>n.textContent)`),[],where+" results "+device);
      assert.deepEqual(await run(`bz.sideways(".results",".results section",".results header")`),[],where+" "+device);
    }
    assert.deepEqual(await run("bz.errors"),[],where);
  }
});

const HOME_PADS={xbox:["A","B","LB","RB","LT","RT"],ps:["✕","○","L1","R1","L2","R2"]};
test("lobby: Xbox and PlayStation badges and a legend that says what each button does here",opts,async t=>{
  const page=await browser(t), {run}=page;
  for (const [width,height,touch] of SIZES) for (const family of ["xbox","ps"]) {
    const where=width+"x"+height+" "+family; await page.open(width,height,{touch});
    await run(`bz.plug("${family}"); bz.m=bz.menu(); bz.frames()`);
    if (!touch) assert.equal(await run("bz.legend().shown"),false,where+" no legend for mouse and keys");
    await run("bz.tap(13)"); assert.equal(await run("bz.m.device+' '+bz.m.family"),"gamepad "+family,where);
    const look=async(name,includes,excludes=[])=>{
      const seen=await run("bz.legend()"); assert.equal(seen.shown,true,where+" "+name); assert.deepEqual(seen.faults,[],where+" "+name);
      const words=seen.entries.join(" | ");
      for (const text of ["Select","Back","Tabs",...includes]) assert.ok(words.includes(text),where+" "+name+" lacks "+text+": "+words);
      for (const text of excludes) assert.ok(!words.includes(text),where+" "+name+" offers "+text+": "+words);
      return seen;
    };
    const home=await look("home",["Local / Online","Rules","Play"],["Guns","Filter","Reset"]);
    for (const face of HOME_PADS[family]) assert.ok(home.faces.includes(face),where+" no "+face+" in "+home.faces);
    assert.ok(await run(`bz.shown(bz.$('[data-do="account"]')) && bz.inside(bz.$('[data-do="account"]')) && bz.$('[data-do="account"]').textContent.includes("@bento_player")`),where+" the handle stays");
    assert.equal(await run(`bz.$('[data-do="account"] em').textContent`),"Synced");

    await run("bz.tap(5)"); assert.equal(await run("bz.m.el.dataset.screen"),"loadout",where);
    for (const slot of ["primary","secondary","operator","melee"]) {
      assert.equal(await run(`bz.$('.kit [data-do^="slot:"][aria-pressed="true"]')?.dataset.do`),"slot:"+slot,where);
      const gun=slot==="primary" || slot==="secondary";
      await look(slot,gun?["Guns · Parts"]:[],gun?["Rules","Play"]:["Guns · Parts","Rules","Play"]);
      assert.deepEqual(await run(`(()=>{const tabs=bz.q('.kit [data-do^="slot:"]'), out=[];
        if (new Set(tabs.map(t=>Math.round(bz.box(t).top))).size!==1) out.push("two rows");
        for (const n of tabs) { if (n.scrollWidth>n.clientWidth+1) out.push("cut "+n.textContent); if (bz.box(n).left<0 || bz.box(n).right>innerWidth) out.push("off "+n.textContent); }
        for (const k of bz.q(".kit .tabs .tab-key")) if (bz.shown(k) && (!k.textContent || !bz.inside(k) || tabs.some(t=>bz.meet(k,t)))) out.push("badge "+k.textContent);
        return [...out,...bz.sideways(".lobby",".kit",".kit .tabs")];})()`),[],where+" "+slot);
      assert.equal(await run(`bz.q(".kit .tabs .tab-key").filter(bz.shown).length`),width>=1050?2:0,where+" bumper badges "+slot);
      if (slot==="melee") {
        const card=await run(`bz.q(".kit .shortcuts>div").filter(n=>getComputedStyle(n).display!=="none").map(n=>[n.querySelector("dt").textContent,[...n.querySelectorAll("kbd")].filter(k=>getComputedStyle(k).display!=="none").map(k=>k.textContent).join()])`);
        assert.deepEqual(card.map(r=>r[0]),["Instant quick slash","Inspect superheated edge"],where+" only what a button does");
        assert.equal(card[0][1],family==="ps"?"R3":"RS",where); assert.ok(card[1][1] && !/[IF3]$/.test(card[1][1]),where+" "+card[1][1]);
        // A badge is the shape of its button, not a key cap.
        assert.ok(await run(`bz.q(".kit .shortcuts kbd[data-glyph]").every(k=>bz.box(k).width<=bz.box(k).height*2.4)`),where+" stretched badge");
      }
      await run("bz.tap(5)");
    }
    // LB and RB went round all four and are back at the start; B goes home from here.
    await run("bz.tap(1)"); assert.equal(await run("bz.m.el.dataset.screen"),"home",where+" B from the Gunsmith");

    await run(`bz.$('[data-do="page:settings"]').click(); bz.frames()`);
    for (let i=0;i<9 && !await run(`bz.$('[data-do="group:Controller"],[data-do^="group:Control"][aria-pressed="true"]')?.getAttribute("aria-pressed")==="true"`);i++) await run("bz.tap(5)");
    await look("settings",["Reset"],["Play","Rules","Guns"]);
    await run("bz.tap(1)"); assert.equal(await run("bz.m.el.dataset.screen"),"home",where+" B from Settings");
    await run(`bz.$('[data-do="page:career"]').click(); bz.frames()`); await look("career",["Filter"],["Play","Rules","Reset"]);
    await run("bz.tap(1)"); assert.equal(await run("bz.m.el.dataset.screen"),"home",where+" B from Career");

    // An open dialog has two buttons and the legend says so.
    await run("bz.tap(3)"); const rules=await run("bz.legend()"); assert.deepEqual(rules.entries.map(e=>e.replace(/^\S+ /,"")),["Select","Back"],where+" rules "+rules.entries); assert.deepEqual(rules.faults,[],where);
    await run("bz.tap(1)"); await look("home again",["Rules"]);
    // Walking down the page never leaves the focus on something that cannot be used.
    for (let i=0;i<14;i++) { await run("bz.tap(13)"); assert.ok(await run("bz.shown(document.activeElement) && !document.activeElement.disabled && bz.m.el.contains(document.activeElement)"),where+" lost focus at step "+i); }
    assert.deepEqual(await run("bz.errors"),[],where);
  }
});

test("results: a controller has its badges, a legend and a way out at every size, with nothing on top of anything",opts,async t=>{
  const page=await browser(t), {run}=page;
  for (const [width,height,touch] of SIZES) for (const family of ["xbox","ps"]) {
    const where=width+"x"+height+" "+family; await page.open(width,height,{touch});
    await run(`bz.plug("${family}"); bz.g=bz.game(${touch}); bz.g.buttons(); bz.g.input.active("gamepad",true); bz.g.result(); bz.frames()`);
    assert.equal(await run("bz.g.hud.el.dataset.device"),"gamepad",where);
    const bar=await run(`(()=>{const n=bz.$(".results .pad-legend"); return {shown:bz.shown(n),words:[...n.children].map(s=>s.textContent.trim().split(/\\s+/).pop()),faces:[...n.querySelectorAll("kbd")].map(k=>k.textContent)};})()`);
    assert.deepEqual(bar,{shown:true,words:["Move","Select","Back"],faces:["✚",...family==="ps"?["✕","○"]:["A","B"]]},where);
    assert.deepEqual(await run(`[".results [data-end=leave] kbd",".results [data-end=again] kbd"].map(s=>bz.shown(bz.$(s)) && bz.$(s).textContent)`),family==="ps"?["○","✕"]:["B","A"],where);
    assert.deepEqual(await run(`(()=>{const out=[], section=bz.$(".results section"), footer=bz.$(".results footer");
      const parts=[...footer.children].filter(bz.shown);
      for (const a of parts) for (const b of parts) if (a!==b && bz.meet(a,b)) out.push("overlap "+a.className+a.textContent.slice(0,20)+" / "+b.className+b.textContent.slice(0,20));
      for (const n of [...parts,...footer.querySelectorAll("button,.pad-legend span,kbd")].filter(bz.shown)) { const r=bz.box(n), s=bz.box(section); if (r.left<s.left-.5 || r.right>s.right+.5 || r.bottom>innerHeight+.5 || r.top<-.5) out.push("outside "+n.textContent.slice(0,30)); }
      for (const n of footer.querySelectorAll("button,.pad-legend span")) if (bz.shown(n) && n.scrollWidth>n.clientWidth+1) out.push("cut "+n.textContent);
      if (innerWidth>=1280 && section.scrollHeight>innerHeight) out.push("scrolls "+section.scrollHeight);
      return [...out,...bz.sideways(".results",".results section",".results footer",".results .pad-legend",".next-card")];})()`),[],where);
    assert.ok(await run(`bz.shown(bz.$(".next-card")) && bz.$(".results footer").firstElementChild.dataset.end==="leave" && bz.$(".results footer").lastElementChild.dataset.end==="again"`),where);
    // The directional pad reaches every control from the first, and never takes the focus off the footer.
    const lost=await run(`(()=>{const footer=bz.$(".results footer"), seen=[footer.querySelector("[data-end=leave]")];
      for (const from of seen) for (const key of ["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"]) { from.focus(); bz.g.hud.resultsKey(key);
        const to=document.activeElement; if (!footer.contains(to)) return ["left the footer by "+key+" from "+from.textContent]; if (!seen.includes(to)) seen.push(to); }
      return bz.q(".results footer button").filter(b=>bz.shown(b) && !b.disabled && !b.closest(".bz-options") && !seen.includes(b)).map(b=>"never reaches "+b.textContent);})()`);
    assert.deepEqual(lost,[],where);
    await run(`bz.$('[data-end="again"]').focus(); bz.g.hud.resultsKey("Enter")`); assert.equal(await run("bz.g.again()"),1,where);
    await run(`bz.$('.bz-choice>.bz-option').focus(); bz.g.hud.resultsKey("Enter")`); assert.ok(await run(`!!document.activeElement.closest(".bz-options")`),where+" the list opens");
    await run(`bz.g.hud.resultsKey("Escape")`); assert.equal(await run("bz.g.left()"),0,where+" B shuts the list first"); assert.ok(await run(`document.activeElement.matches(".bz-choice>.bz-option")`),where);
    await run(`bz.g.hud.resultsKey("Escape")`); assert.equal(await run("bz.g.left()"),1,where+" then leaves");
    // Mouse and keys get the buttons alone.
    await run(`bz.g.hud.device("kbm"); true`); assert.equal(await run(`bz.shown(bz.$(".results .pad-legend"))`),false,where);
    assert.deepEqual(await run("bz.errors"),[],where);
  }
});
