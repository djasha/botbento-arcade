import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {build} from "vite";
import {iconBtn} from "../src/icons.js";
import {watchRoster} from "../src/games/blockzero/match-tools.js";

test("director uses the living camera order, including teammate priority and departures",()=>{
  const me={team:0,alive:false}, a={team:1,alive:true}, b={team:0,alive:true}, c={team:0,alive:true};
  const match={list:[me,a,b,c],rules:{teams:true}}, roster=watchRoster(match);
  const pair=roster(me);
  assert.deepEqual(pair,[b,c]);
  assert.equal(roster(me),pair,"no list allocation on a steady frame");
  b.alive=false; assert.deepEqual(roster(me),[c]);
  match.list.pop(); assert.deepEqual(roster(me),[a]);
  b.alive=true; assert.deepEqual(roster(me),[b]);
  assert.deepEqual(roster(null),[a,b],"an observer can see either side");
  b.team=1; assert.deepEqual(roster(me),[a,b]);
  a.team=0; assert.deepEqual(roster(me),[a]);
  me.team=1; assert.deepEqual(roster(me),[b]);
  a.alive=b.alive=false; assert.deepEqual(roster(me),[]);
});

// The production match, theatre, camera, input and HUD. Drive a snapshot at a
// time so a target cannot die between a real pointer press and its assertion.
const entry=`
  import * as T from "three";
  import {createMatch} from "/src/games/blockzero/sim.js";
  import {mapWorld} from "/src/games/blockzero/maps/registry.js";
  import {createTheatre} from "/src/games/blockzero/theatre.js";
  import {createHud} from "/src/games/blockzero/hud.js";
  import {createInput} from "/src/games/blockzero/input.js";
  import {createFeed} from "/src/games/blockzero/feed.js";
  import {matchTools} from "/src/games/blockzero/match-tools.js";
  import {watchedBy} from "/src/games/blockzero/spectator.js";
  import {LOOKS} from "/src/games/blockzero/operators.js";
  import {setArtBudget,loadMapArt,prepareAssets} from "/src/games/blockzero/assets.js";
  import * as lighting from "/src/games/blockzero/quality.js";

  const root=document.querySelector(".stage"), $=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)], canvas=$("#world");
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  let reads=0;
  const rect=Element.prototype.getBoundingClientRect, box=n=>rect.call(n);
  Element.prototype.getBoundingClientRect=function(){ reads++; return box(this); };
  const shown=n=>n && box(n).width && box(n).height && getComputedStyle(n).visibility!=="hidden";
  const check=(ok,message)=>{if(!ok) throw Error(innerWidth+"x"+innerHeight+" "+message);};
  const describe=n=>[n.id||n.className,...["left","top","right","bottom"].map(k=>Math.round(box(n)[k]))].join(" ");
  const clear=(n,m)=>{
    const a=box(n), b=box(m);
    check(a.right<=b.left || b.right<=a.left || a.top>=b.bottom || b.top>=a.bottom,describe(n)+" meets "+describe(m));
  };
  function layout(dead) {
    const bar=$(".watch-bar"), death=$(".death");
    check(shown(bar) && !!shown(death)===dead,"wrong stack");
    if(dead) check(box(death).bottom<box(bar).top,describe(death)+" not above "+describe(bar));
    for(const n of [bar,death].filter(shown)) {
      const b=box(n);
      check(b.left>=0 && b.right<=innerWidth && b.top>=0 && b.bottom<=innerHeight,describe(n)+" offscreen");
      for(const other of all(".sweep,.squad,.feed,.frag,.talk,.corner button,.hudtop button,.bz-touch button,.redeploy,.ring-strip,.telemetry,.match,.net,.medal").filter(shown)) clear(n,other);
    }
    for(const n of [document.documentElement,document.body,root,bar,...bar.children,death]) {
      check(n.scrollWidth<=n.clientWidth,describe(n)+" overflow "+(n.scrollWidth-n.clientWidth));
    }
    const buttons=all(".watch-bar button");
    // The host puts Report in Pause at 530px and below.
    check(buttons.length===4 && (innerWidth<=530 || shown($("#report-issue"))) && shown($("#pause")),"missing controls");
    check(!!$(".hud.coarse")===(innerWidth<1080),"wrong device "+$(".hud").dataset.device);
    for(const n of buttons) {
      const b=box(n);
      check(b.width>=44 && b.height>=(innerWidth<1080?40:32) && n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),"blocked "+describe(n));
      for(const m of buttons) if(n!==m) clear(n,m);
      for(const m of all(".watch-who strong,.watch-hp,.watch-kit")) clear(n,m);
    }
    return [describe(bar),dead?describe(death):"live"];
  }
  window.begin=async ()=>{
    const world=mapWorld("neonquay"), gl=canvas.getContext("webgl2",{powerPreference:"low-power",preserveDrawingBuffer:true});
    const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    check(device.includes("SwiftShader"),device);
    const settings={graphics:"high",shadows:true,aa:"smaa",bloom:true,fov:85,keys:{},motion:true};
    const renderer=new T.WebGLRenderer({canvas,context:gl}), camera=new T.PerspectiveCamera(60,innerWidth/innerHeight,.05,900);
    const stage={scene:new T.Scene(),camera,renderer,setDraw(){}};
    renderer.setSize(innerWidth,innerHeight,false); renderer.shadowMap.type=T.PCFShadowMap;
    const loadout={primary:"bx14",secondary:"m9",builds:{bx14:{optic:"holo"}}};
    setArtBudget("high");
    const [art,pack]=await Promise.all([loadMapArt("neonquay",world.manifest),prepareAssets(loadout)]);
    const theatre=createTheatre({world,stage,art,pack,lighting,high:true,settings});
    const roster=["Viper","Kestrel","Atlas","Echo","Rook","Jett","Frost","Flint","Sable","Ghost","Onyx","Mako"]
      .map((name,id)=>({id,name,bot:false,team:Math.floor(id/2)%2,loadout}));
    const match=createMatch({world,mode:"tdm",roster,seed:38}), [me,p,foe]=match.list;
    match.step(); match.directoryMode="tdm"; match.score=[32,29];
    const x=-17.84,z=2.49,yaw=Math.atan2(x+4.16,z+2.06);
    Object.assign(p,{x,y:0,z,yaw,pitch:.055,look:1,kills:12,deaths:3,streak:4,hp:82});
    Object.assign(p.guns[0],{mag:24,reserve:90});
    const place=(q,side,depth,turn)=>{
      const sx=x-Math.sin(yaw)*depth+Math.cos(yaw)*side, sz=z-Math.cos(yaw)*depth-Math.sin(yaw)*side;
      Object.assign(q,{x:sx,z:sz,y:Math.max(0,world.collision.ground(sx,1,sz,.3,2,false)),yaw:yaw+turn});
    };
    place(match.list[4],-2.6,7.5,.5); place(match.list[5],3.4,13,-.4);
    place(foe,-1.5,27,2.6); place(match.list[3],6,34,3.4);
    for (const q of match.list) q.shield=0;
    theatre.attach(match,me.id); theatre.post.resize(); await theatre.map.details.start?.();
    const pad={id:"Xbox",connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    let connected=false;
    Object.defineProperty(navigator,"getGamepads",{value:()=>connected?[pad]:[]});
    const input=createInput({element:canvas,settings,initialDevice:"kbm",onDevice:k=>hud.device(k),onAction:(a,d)=>tools.action(a,d)});
    const hud=createHud(root,{label:input.label,touch:false}), net={spectate:true,observer:true};
    const tools=matchTools({hud,match,input,net,me:()=>me,data:{settings},looks:LOOKS,active:()=>true,reset(){}});
    const feed=createFeed({theatre,hud,manifest:world.manifest,settings});
    const extra={camera,online:true}, spy=watchedBy(world.collision);
    hud.show(true); hud.device(input.device);
    const tick=(draw=false,dt=1/60)=>{
      const shot=tools.update(dt);
      if(draw) { theatre.focus(shot.watched); theatre.capture(); theatre.render(dt,shot); theatre.post(); }
      extra.device=input.device; feed.update(dt,extra);
      if(shot.watched) check(shot.watched.id===spy.id && !!shot.place===(spy.mode!=="1P"),"camera and HUD disagree");
      return [spy.id,spy.mode,$(".watch-who strong").textContent,$(".watch-mode span").textContent,$(".watch-bar header em").textContent];
    };
    const key=code=>dispatchEvent(new KeyboardEvent("keydown",{code,cancelable:true}));
    key("Digit2");
    for(let i=0;i<3;i++) tick(true,.15);
    await document.fonts.ready; await frame(); await frame();
    const bar=$(".watch-bar"), hp=$(".watch-hp"), gun=$(".watch-kit strong"), ammo=$(".watch-kit b"), streak=$(".watch-kit i");
    function telemetry() {
      const label=bar.textContent;
      for(const word of ["Kestrel","2 / 12","1ST PERSON","ALPHA","Kira","82 HP",p.guns[0].stats.name,"24 / 90","K/D 12 / 3","4 STREAK"]) check(label.includes(word),word+" missing in "+label);
      const side=getComputedStyle(bar).borderLeftColor;
      key("BracketRight"); tick(); check(getComputedStyle(bar).borderLeftColor!==side && bar.textContent.includes("BRAVO"),"team accent"); key("BracketLeft"); tick();
      for(const [health,color] of [[61,"61, 230, 158"],[60,"255, 184, 74"],[31,"255, 184, 74"],[30,"255, 56, 92"],[1,"255, 56, 92"]]) {
        p.hp=health; tick();
        check(hp.querySelector("u").style.transform==="scaleX("+health/100+")" && getComputedStyle(hp).color==="rgb("+color+")","health "+health);
      }
      p.maxHp=200; p.hp=100; tick(); check(hp.querySelector("u").style.transform==="scaleX(0.5)","custom health");
      p.hp=82; p.maxHp=100; p.streak=1; p.kills=13; p.deaths=4; p.gun=1; tick();
      check(gun.textContent===p.guns[1].stats.name && !shown(streak) && bar.textContent.includes("K/D 13 / 4"),"secondary and score");
      p.gun=0; p.streak=2; p.guns[0].mag=0; tick();
      check(shown(streak) && streak.textContent==="2 STREAK" && ammo.textContent==="0 / 90","empty magazine");
      p.remote=true; tick(); check(shown(ammo) && ammo.textContent==="0","directory magazine");
      p.guns[0].mag=17; tick(); check(ammo.textContent==="17","live magazine only");
      p.knife=true; tick(); check(gun.textContent==="Thermal Katana" && !shown(ammo),"katana");
      p.knife=false; p.seat=0;
      for(const [ride,name] of [[{air:true},"MI-24 HIND"],[{style:"bike"},"KUSANAGI GT"]]) {
        p.ride=ride; tick();
        check(!shown(gun) && !shown(ammo) && $(".watch-kit span").textContent===name,"driving "+name);
      }
      p.seat=1; tick(); check(shown(gun) && shown(ammo),"passengers can shoot");
      Object.assign(p,{ride:null,seat:-1,remote:false,kills:12,deaths:3,streak:4}); p.guns[0].mag=24; tick();
      connected=true;
      for(const [button,id] of [[5,2],[4,1],[7,2],[6,1]]) {
        pad.buttons[button].pressed=true; tick(); tick(); check(spy.id===id,"one step per pad press "+button);
        pad.buttons[button].pressed=false; tick();
      }
      connected=false; tick(); input.active("kbm",true);
      for(const [button,id] of [[0,2],[2,1]]) { canvas.dispatchEvent(new MouseEvent("mousedown",{button})); tick(); check(spy.id===id,"mouse "+button); }
      key("KeyV"); tick(); check(spy.mode==="3P","keyboard camera"); key("KeyV"); key("KeyV"); tick();
      foe.alive=false; tick(); check(bar.textContent.includes("2 / 11"),"roster death");
      foe.alive=true; tick(); check(bar.textContent.includes("2 / 12"),"roster return");
    }
    async function settle() {
      theatre.activePings=[{kind:"move",x:x+30,y:2,z:z-5,distance:30,alpha:1,screen:{}}];
      for(let i=0;i<35;i++) { tick(); await frame(); }
      check(shown($(".ping")),"no active ping");
    }
    async function steady() {
      let writes=0;
      const observer=new MutationObserver(records=>{writes+=records.length;}), opts={childList:true,attributes:true,characterData:true,subtree:true};
      observer.observe(bar,opts); observer.observe($(".match-tools"),opts); observer.observe(hud.el,{attributes:true});
      const start=reads;
      for(let i=0;i<120;i++) { tick(); await frame(); }
      const result={reads:reads-start,writes:writes+observer.takeRecords().length};
      observer.disconnect();
      return result;
    }
    function stageBattle(on) {
      match.br=on; match.directoryMode=on?"resurgence":"tdm";
      match.ring=on?{warmup:0,alive:31,squads:9,squadSize:4,phase:3,left:15,active:true,closing:true,hold:0,dropShield:0,capacity:48,radius:80,x:0,z:0}:null;
    }
    async function scene(dead) {
      await frame();
      renderer.setSize(innerWidth,innerHeight,false); camera.aspect=innerWidth/innerHeight; theatre.post.resize();
      net.spectate=net.observer=!dead;
      Object.assign(me,{alive:!dead,hp:dead?0:100,respawn:dead?3.6:0});
      extra.killer=dead?{id:foe.id,name:"Atlas",operator:"Brig",weapon:"bx14",zone:"head",distance:34,finish:"Ember Weave"}:null;
      key(dead?"Digit1":"Digit2"); input.active(innerWidth<1080?"touch":"kbm",true);
      tick(true); tick(true); await frame(); await frame();
      return layout(dead);
    }
    function stress(dead) {
      const name=p.name; p.name="Kestrel_With_A_Very_Long_Callsign";
      hud.said({name:"Viper",text:"Hold the west bridge. Regroup at the next crossing.",team:true});
      try {
        for(const battle of [false,true]) {
          stageBattle(battle);
          for(let i=0;i<3;i++) hud.event({type:"kill",id:4,target:3,weapon:"bx14"});
          tick(); layout(dead);
          check(dead?(!battle || shown($(".redeploy"))):shown($(".sweep")) && all(".feed .frag").some(shown) && (!battle || shown($(".squad"))),"missing neighbouring HUD");
          hud.type(true); tick(); layout(dead); hud.type(false);
        }
      } finally {
        hud.type(false); p.name=name; stageBattle(false); hud.clear(); tick(false,8);
      }
    }
    function respawn() {
      Object.assign(me,{alive:true,hp:100,respawn:0}); tick();
      check(!shown(bar) && !shown($(".death")) && !hud.el.classList.contains("watching"),"respawn clears both cards");
    }
    window.game={telemetry,settle,steady,scene,stress,respawn,tick,gl,box,$,
      clearPing(){theatre.activePings=[]; tick();}};
  };
`;

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const gallery=new URL("../docs/performance/blockzero-wave38b/",import.meta.url);
const capture=process.env.BZ_WAVE38B_CAPTURE==="1";
const bundle=()=>build({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"38b"'},
  plugins:[{name:"director38",resolveId:id=>id==="director38"?"\0director38":null,load:id=>id==="\0director38"?entry:null}],
  build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"director38",output:{entryFileNames:"director.js"}}}});

async function browser(t,errors) {
  const {output}=await bundle(), files=new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
  const css=["style","play"].map(name=>readFileSync("src/"+name+".css","utf8")).join("\n");
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="icon" href="data:,"><style>${css}</style><body class="game"><main class="stage" data-mode="play" data-live="match">
    <canvas id="world"></canvas><div class="hudtop"><div class="tools">${iconBtn("flag","Report issue","report-issue")}${iconBtn("pause","Pause","pause")}</div></div>
    </main><script type="module" src="/director.js"></script>`;
  const server=createServer((req,res)=>{
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/") return res.writeHead(200,{"content-type":"text/html"}).end(html);
    if(files.has(path)) return res.writeHead(200,{"content-type":"text/javascript"}).end(files.get(path));
    if(path.startsWith("/blockzero/") && existsSync("public"+path)) return res.end(readFileSync("public"+path));
    res.writeHead(404).end();
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const scratch=join(homedir(),".cache","botbento-scratch"); mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-38b-"));
  const child=spawn(chrome,["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-dev-shm-usage","--no-first-run","--mute-audio",
    "--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","pipe"],env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let socket,id=0,stderr="";
  child.stderr.on("data",chunk=>{stderr=(stderr+chunk).slice(-1500);});
  const exited=new Promise(done=>child.once("exit",done));
  t.after(async()=>{
    if(socket?.readyState===WebSocket.OPEN) { send("Browser.close").catch(()=>{}); await Promise.race([exited,delay(5000,null,{ref:false})]); }
    if(child.exitCode===null && !child.signalCode) { child.kill(); await exited; }
    socket?.close(); server.closeAllConnections(); server.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:250});
  });
  const portFile=join(dir,"DevToolsActivePort");
  for(let i=0;i<400 && child.exitCode===null && !child.signalCode && !existsSync(portFile);i++) await delay(75);
  assert.ok(existsSync(portFile),"Chrome failed to start. "+stderr);
  const port=readFileSync(portFile,"utf8").split("\n")[0], tabs=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  socket=new WebSocket(tabs.find(tab=>tab.type==="page").webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done; socket.onerror=fail;});
  const pending=new Map();
  socket.onmessage=({data})=>{
    const m=JSON.parse(data), job=pending.get(m.id), p=m.params;
    if(m.method==="Runtime.exceptionThrown") errors.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text);
    if(m.method==="Runtime.consoleAPICalled" && p.type==="error") errors.push(p.args.map(a=>a.value??a.description).join(" "));
    if(m.method==="Log.entryAdded" && (p.entry.level==="error" || /GL_INVALID|WebGL: INVALID|ResizeObserver/.test(p.entry.text))) errors.push(p.entry.text);
    if(m.method==="Network.responseReceived" && p.response.status>=400) errors.push(p.response.status+" "+p.response.url);
    if(m.method==="Network.loadingFailed" && !p.canceled) errors.push(p.errorText);
    if(job) { pending.delete(m.id); m.error?job.reject(Error(m.error.message)):job.resolve(m.result); }
  };
  function send(method,params={}) { const job=Promise.withResolvers(); pending.set(++id,job); socket.send(JSON.stringify({id,method,params})); return job.promise; }
  await send("Runtime.enable"); await send("Network.enable"); await send("Log.enable");
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if(exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  const size=async (width,height)=>{ const mobile=width<1080; await send("Emulation.setDeviceMetricsOverride",{width,height,mobile,deviceScaleFactor:1}); await send("Emulation.setTouchEmulationEnabled",{enabled:mobile}); };
  async function open(width,height) {
    await size(width,height);
    const url="http://127.0.0.1:"+server.address().port+"/";
    await send("Page.navigate",{url});
    for(let i=0;i<150;i++) { await delay(50); if(await run(`location.href===${JSON.stringify(url)} && !!window.begin`).catch(()=>false)) break; }
    await run("begin()");
  }
  async function shoot(name) {
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
    mkdirSync(gallery,{recursive:true}); writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
  }
  return {run,size,open,shoot,send};
}

const proofs=["spectator-director-desktop-1920","spectator-killcam-stack-1920","spectator-mobile-844"];
test("SwiftShader live spectator director",{skip:!chrome,timeout:300000},async t=>{
  const errors=[], {open,size,run,send,shoot}=await browser(t,errors);
  await open(1920,1080);
  await t.test("operator, accent, health bands, kit, vehicle, K/D, streak and input shortcuts",()=>run("game.telemetry()"));
  await t.test("120 spectator frames with a ping cause zero layouts, bounds reads or director mutations",async()=>{
    await send("Performance.enable");
    const layouts=async()=>(await send("Performance.getMetrics")).metrics.find(m=>m.name==="LayoutCount").value;
    await run("game.settle()");
    const before=await layouts(), counts=await run("game.steady()"), after=await layouts();
    await run("game.clearPing()");
    assert.deepEqual({...counts,layouts:after-before},{reads:0,writes:0,layouts:0});
  });
  for(const [width,height] of [[844,390],[320,568],[390,844],[1920,1080],[1280,720]]) await t.test(width+"×"+height+" mouse / touch, killcam, chat, squad and redeploy",async t=>{
    const touch=width<1080;
    await size(width,height);
    async function press(selector) {
      const point=await run(`(()=>{const b=game.box(game.$('${selector}'));return {x:b.x+b.width/2,y:b.y+b.height/2};})()`);
      if(touch) {
        await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
        await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      } else {
        for(const type of ["mousePressed","mouseReleased"]) await send("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1});
      }
      return run("game.tick(true)");
    }
    t.diagnostic((await run("game.scene(false)")).join(" / "));
    if(capture && (width===1920 || width===844)) await shoot(proofs[width===1920?0:2]);
    assert.deepEqual(await press('[data-watch="1"]'),[2,"1P","Atlas","1ST PERSON","3 / 12"]);
    assert.deepEqual(await press('[data-watch="-1"]'),[1,"1P","Kestrel","1ST PERSON","2 / 12"]);
    for(const [button,mode,label] of [[".watch-cam","3P","3RD PERSON"],[".watch-mode","Free","FREE CAM"],[".watch-cam","1P","1ST PERSON"]]) {
      assert.deepEqual(await press(button),[1,mode,"Kestrel",label,"2 / 12"]);
    }
    await run("game.stress(false)");
    t.diagnostic((await run("game.scene(true)")).join(" / "));
    if(capture && width===1920) await shoot(proofs[1]);
    await run("game.stress(true); game.respawn()");
    assert.equal(await run("game.gl.getError()"),0);
    assert.deepEqual(errors,[]);
  });
  assert.deepEqual(errors,[]);
});

test("three WebP proofs ship at the requested native sizes",()=>{
  for(const name of proofs) {
    const file=readFileSync(new URL(name+".webp",gallery));
    assert.equal(file.toString("latin1",8,12),"WEBP");
    const kind=file.toString("latin1",12,16);
    assert.deepEqual(kind==="VP8 "?[file.readUInt16LE(26)&16383,file.readUInt16LE(28)&16383]:kind==="VP8X"?[file.readUIntLE(24,3)+1,file.readUIntLE(27,3)+1]:null,
      name===proofs[2]?[844,390]:[1920,1080],name);
  }
});
