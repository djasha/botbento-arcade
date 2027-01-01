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
import {createFeed} from "../src/games/blockzero/feed.js";
import {radar} from "../src/games/blockzero/hud.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createMatch} from "../src/games/blockzero/sim.js";

function matchFeed(t,mode,squadSize) {
  const world=mapWorld("neorebirth"), match=createMatch({world,mode,squadSize});
  const p=match.list[0], theatre={viewer:p.id,match,actors:new Map(),ear:p,hands:{},project:()=>false,fx:{support(){}}};
  const hud={el:{clientWidth:800,clientHeight:600},update(){}}, extra={camera:{fov:60,aspect:4/3}};
  const feed=createFeed({theatre,hud,manifest:world.manifest,settings:{}});
  t.after(feed.dispose);
  const tick=()=>feed.update(1/60,extra);
  tick();
  return {match,tick,view:feed.view};
}

test("the same three squad slots survive mounting, redeploy, elimination and a shorter roster",t=>{
  const {match,tick,view}=matchFeed(t,"resurgence",4), [me,a,b,c,enemy]=match.list;
  const list=view.squad, slots=list.slice();
  const allies=view.radar.allies, firstDot=allies[0];
  assert.equal(slots.length,3);
  Object.assign(a,{hp:51,x:me.x+3,y:me.y+4,z:me.z+12,ride:match.vehicles[0]});
  b.shield=0; match.hurt(b,enemy,250,"bx14");
  Object.assign(c,{alive:false,respawn:4,eliminated:true});
  tick();
  assert.deepEqual(list.map(m=>m.name),[a.name,b.name,c.name]);
  assert.deepEqual([list[0].hp,list[0].dist,list[0].ride,list[0].alive],[51,13,true,true]);
  assert.deepEqual([list[1].hp,list[1].alive,list[1].redeploy],[0,false,12]);
  assert.equal(list[2].redeploy,0);
  assert.equal(view.radar.allies.length,0);
  assert.equal(view.radar.halfFov,Math.atan(Math.tan(Math.PI/6)*4/3));
  b.respawn=2.05; tick(); assert.equal(list[1].redeploy,3);
  b.respawn=0; b.remote=true; tick(); assert.ok(list[1].returning && !list[1].redeploy);
  match.ring.active=false; tick(); assert.equal(list[1].returning,false);
  a.ride=null; c.away=true; tick(); assert.equal(list.length,2);
  c.away=false; match.spawn(b); enemy.team=me.team;
  for(let frame=0;frame<600;frame++) {
    tick();
    assert.equal(view.squad,list);
    assert.equal(list.length,3);
    for(let i=0;i<3;i++) assert.equal(list[i],slots[i]);
  }
  assert.ok(!list[0].ride && list[1].alive && !list[1].redeploy && !list[1].returning);
  assert.equal(view.radar.allies,allies);
  assert.equal(allies[0],firstDot);
});

test("only team battles publish the roster, including a non-redeploying BR duo",t=>{
  for(const [mode,size,n] of [["br",2,1],["br",1,0],["resurgence",1,0],["tdm",4,0],["ffa",4,0]]) {
    const {match,view,tick}=matchFeed(t,mode,size);
    assert.equal(view.squad.length,n,mode+" "+size);
    if(n) {
      const mate=match.list[1]; mate.shield=0;
      match.hurt(mate,match.list[2],250,"bx14"); tick();
      assert.ok(!view.squad[0].alive && !view.squad[0].redeploy);
      mate.team++; tick(); assert.equal(view.squad.length,0);
    }
  }
});

test("compass bearings, vehicle headings, drops, storm and edge pins reuse their paths",t=>{
  let paths=0;
  class Path { constructor(data){ this.data=data; paths++; } moveTo(){} lineTo(){} }
  const saved=globalThis.Path2D;
  globalThis.Path2D=Path;
  t.after(()=>{ if(saved) globalThis.Path2D=saved; else delete globalThis.Path2D; });
  const labels=[],fleet=[],arcs=[],fills=[],lines=[],stack=[];
  let angle=0;
  const c={
    createRadialGradient:()=>({addColorStop(){}}),createConicGradient:()=>({addColorStop(){}}),
    setTransform(){angle=0;},clearRect(){},beginPath(){},moveTo(){},lineTo(x,y){lines.push([x,y]);},closePath(){},
    save(){stack.push(angle);},restore(){angle=stack.pop();},rotate(a){angle+=a;},translate(){},scale(){},
    clip(){},stroke(){},rect(){},fillRect(){},strokeRect(){},
    arc(x,y,r){arcs.push(r);},fillText(word,x,y){labels.push([word,Math.round(x),Math.round(y),this.fillStyle]);},
    fill(p){if(p instanceof Path) fleet.push([p.data,this.fillStyle,angle]); else fills.push(p);}
  };
  const draw=radar({getContext:()=>c}), made=paths;
  const state={x:0,z:0,side:2,yaw:Math.PI/2,walls:[-1,0,1,0],battle:true,zone:{x:1,z:0,r:6},
    allies:[{x:-22,z:0,yaw:.4}],enemies:[{x:-5,z:8}],call:{x:0,z:70},
    vehicles:[{team:2},{style:"quadra"},{style:"bike",team:1},{air:true},{hp:0}].map((v,i)=>({x:2,z:i*5,hp:300,yaw:i/4,...v})),
    pings:["move","danger","vehicle"].map((kind,i)=>({x:i*30,z:60,kind,alpha:.8}))};
  const drops=[{x:0,z:0,state:"ready"},{x:20,z:12,state:"claimed"}];
  draw(state,2,true,0,drops);
  assert.deepEqual(labels.map(([letter,x,y])=>[letter,x,y]),[["N",145,1],["E",0,146],["S",-145,1],["W",-0,-144]]);
  assert.notEqual(labels[0][3],labels[1][3]);
  assert.equal(new Set(fleet.map(v=>v[0])).size,4);
  assert.deepEqual(fleet.map(v=>v[1]),["#4fe9da","#99afc1","#ff3658","#99afc1"]);
  for(let i=0;i<4;i++) assert.equal(fleet[i][2],state.yaw-i/4);
  assert.ok(fills.includes("evenodd") && arcs.includes(45));
  assert.equal(arcs.filter(r=>r===17).length,1);
  assert.equal(lines.filter(([x,y])=>x===0 && y===-135).length,4);
  state.battle=false; state.zone={p:[100,0,0],owner:2,r:3}; state.yaw=0;
  labels.length=lines.length=arcs.length=0;
  draw(state,2,false,.7,drops);
  assert.equal(labels[0][2],-144); assert.ok(arcs.includes(22));
  assert.equal(lines.filter(([x,y])=>x===0 && y===-135).length,5);
  assert.equal(stack.length,0); assert.equal(paths,made);
});

// Real match, theatre, HUD and touch controls. Set BZ_WAVE34B_CAPTURE=1 to also
// stream the full maps and export three frames of the live WebGL compositor.
const entry=`
  import * as T from "three";
  import {createMatch} from "/src/games/blockzero/sim.js";
  import {mapWorld} from "/src/games/blockzero/maps/registry.js";
  import {createTheatre} from "/src/games/blockzero/theatre.js";
  import {createHud} from "/src/games/blockzero/hud.js";
  import {createInput} from "/src/games/blockzero/input.js";
  import {createFeed} from "/src/games/blockzero/feed.js";
  import {setArtBudget,loadMapArt,prepareAssets} from "/src/games/blockzero/assets.js";
  import * as lighting from "/src/games/blockzero/quality.js";

  const root=document.querySelector(".stage"), canvas=document.querySelector("#world"), touch=innerWidth<1080;
  const $=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)];
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  const visible=n=>n.getBoundingClientRect().width>0 && n.getBoundingClientRect().height>0 && getComputedStyle(n).visibility!=="hidden";
  const faults=[];
  function layout(where) {
    const nodes=all(".match,.sweep,.sweep.scan b,.mate,.frag,.net,.ring-strip,.vitals,.arsenal,.talk,.corner button,.bz-touch button,.hudtop button,.medal,.multi,.radio,.line-banner,.staging").filter(visible);
    const name=n=>n.id||n.dataset.action||n.dataset.tool||n.className;
    for(const [i,n] of nodes.entries()) {
      const a=n.getBoundingClientRect();
      if(a.left<0 || a.right>innerWidth || a.top<0 || a.bottom>innerHeight) faults.push(where+" outside "+name(n));
      for(const o of nodes.slice(i+1)) {
        const b=o.getBoundingClientRect();
        if(a.right>b.left && a.left<b.right && a.top<b.bottom && a.bottom>b.top)
          faults.push(where+" "+name(n)+" meets "+name(o)+" "+[a.x,a.y,a.right,a.bottom,b.x,b.y,b.right,b.bottom].map(Math.round));
      }
    }
    for(const n of [document.documentElement,root,$(".hud"),...all(".readouts,.squad,.mate,.frag,.talk,.calls")])
      if(n.scrollWidth>n.clientWidth) faults.push(where+" overflow "+name(n)+" "+(n.scrollWidth-n.clientWidth));
  }

  window.exercise=async (mode,proof)=>{
    const combat=mode==="tdm", map=combat?"neonquay":"neorebirth", world=mapWorld(map);
    const gl=canvas.getContext("webgl2",{powerPreference:"low-power",preserveDrawingBuffer:true});
    const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    if(!device.includes("SwiftShader")) throw Error(device);
    const settings={overlay:combat,graphics:"high",shadows:true,aa:"smaa",bloom:true,fov:85,keys:{},motion:false};
    const stage={scene:new T.Scene(),camera:new T.PerspectiveCamera(60,innerWidth/innerHeight,.05,900),setDraw(){}};
    const loadout={primary:"bx14",secondary:"m9",builds:{bx14:{optic:"holo"}}};
    let art,pack;
    if(proof) {
      const renderer=stage.renderer=new T.WebGLRenderer({canvas,context:gl});
      renderer.setSize(innerWidth,innerHeight); renderer.shadowMap.type=T.PCFShadowMap;
      setArtBudget("high"); [art,pack]=await Promise.all([loadMapArt(map,world.manifest),prepareAssets(loadout)]);
    }
    const theatre=createTheatre({world,stage,art,pack,lighting,high:proof,settings});
    const roster=["Viper","Nova","Atlas","Echo","Rook","Jett","Frost","Flint","Sable","Ghost","Onyx","Mako"].map((name,id)=>({id,name,bot:false,loadout}));
    const match=createMatch({world,mode,squadSize:4,roster,seed:34});
    const [p,a,b,d,enemy]=match.list;
    for(const q of match.list) q.shield=0;
    // Force a short exchange deterministically through the simulation's kill pipeline.
    match.step();
    const kill=(from,to,how,zone)=>match.hurt(match.list[to],match.list[from],250,how,zone);
    kill(4,9,"orbital"); kill(8,5,"vehicle"); kill(2,7,"melee"); kill(11,6,"longbow");
    const target=combat?a:enemy;
    Object.assign(target,{x:p.x+10,y:p.y,z:p.z});
    kill(0,target.id,"bx14","head");
    if(!combat) kill(8,3,"longbow");
    const events=match.drain();
    match.step();
    const [x,y,z,tx,ty,tz]=combat?[-17.84,0,2.49,-4.16,2.4,-2.06]:[-30.3,9.08,59,-16,6.4,29];
    Object.assign(p,{x,y,z,yaw:Math.atan2(x-tx,z-tz),pitch:Math.atan2(ty-y-1.6,Math.hypot(x-tx,z-tz)),hp:87});
    if(!combat) {
      Object.assign(match.ring,{x:0,z:0,phase:2,hold:19,left:42,radius:79,active:mode==="resurgence"});
      Object.assign(a,{x:x-14,y,z:z+9,hp:92});
      const car=match.vehicles[0]; car.team=p.team; car.seats[0]=b.id;
      Object.assign(b,{ride:car,x:car.x,y:car.y,z:car.z,hp:46,seat:0});
      Object.assign(d,{x:x+5,y,z:z-9});
      match.vehicles[2].team=enemy.team;
      Object.assign(match.list[10],{x:x+13,y:0,z:z-15,ping:1});
      match.drops.push({id:1,state:"ready",x:x+18,z:z+6,y:0,groundY:0,age:2});
      match.ring.drops=match.drops;
    }
    theatre.attach(match,p.id); theatre.post?.resize();
    if(proof) await theatre.map.details.start?.();
    for(let i=0;i<45;i++){ theatre.capture(); theatre.render(1/60,{mode:"play"}); }
    const input=createInput({element:canvas,settings,initialDevice:touch?"touch":"kbm"});
    const hud=createHud(root,{label:input.label,touch});
    hud.show(true); hud.device(input.device);
    const feed=createFeed({theatre,hud,manifest:world.manifest,settings});
    const extra={camera:stage.camera,online:true,device:input.device,ping:38,telemetry:{rttMs:38,jitterMs:4,quality:"excellent",packetLossPct:0}};
    const tick=(dt=1/60)=>feed.update(dt,extra);
    tick(); await frame();
    const original=all(".frag,.mate");
    hud.event({type:"kill",id:4,target:0,weapon:"m9"}); tick();
    if(!$(".frag.own[data-row='0']")) faults.push("no victim accent");
    for(const e of events) if(e.type==="kill" && e.target!==3) hud.event(e);
    tick(.25);
    if(!$(".frag.own[data-row='0'] em:not([hidden])")) faults.push("no headshot accent");
    if(!combat || touch) hud.said({team:true,name:"Nova",text:"Hold",side:"#62f7e3"});
    await document.fonts.ready; await frame(); await frame();
    if(proof) { theatre.post(); theatre.post(); }
    if(!combat || touch) { layout("medal"); tick(1.65); tick(1.65); }
    await frame();
    layout("live");
    if(combat && !visible($(".net-link"))) faults.push("missing link");
    if(!visible($(".frag.own"))) faults.push("missing highlighted pill");
    if(!combat && (!$(".squad").textContent.includes(mode==="br"?"ELIMINATED":"REDEPLOYING") || !$(".squad").textContent.includes("IN VEHICLE"))) faults.push("states");
    if(touch && (!visible($("#pause")) || !visible($("[data-tool=chat]")) || !visible($(".bz-touch button")) || innerWidth>530 && !visible($("#report-issue")))) faults.push("missing controls");
    if(original.some((n,i)=>n!==all(".frag,.mate")[i])) faults.push("pool replaced");
    const changes=new MutationObserver(()=>{});
    for(const n of [$(".squad"),$(".feed")]) changes.observe(n,{attributes:true,childList:true,characterData:true,subtree:true});
    for(let i=0;i<30;i++) tick(0);
    if(changes.takeRecords().length) faults.push("unchanged frame rewrote the roster or feed");
    changes.disconnect();
    for(const id of ["vehicle","orbital","melee","bx14"]) if(!$('.frag [data-id="'+id+'"]:not([hidden]) svg')) faults.push("no "+id+" icon");
    const radar=$(".sweep canvas"), data=radar.getContext("2d").getImageData(0,0,radar.width,radar.height).data;
    let pixels=0;
    for(let i=3;i<data.length;i+=4) if(data[i]>64) pixels++;
    window.drawer=async()=>{
      hud.type(true,true); tick(); await frame(); layout("drawer");
      if(all(".calls button").filter(visible).length!==6) faults.push("missing calls");
      $(".calls [data-call=Hold]").click(); tick(); await frame();
      if(visible($(".talk form"))) faults.push("drawer failed to close");
      if(!combat) {
        Object.assign(extra.telemetry,{packetLossPct:9,jitterMs:22,quality:"poor"});
        p.uav=12; settings.overlay=true;
        tick(); await frame(); layout("UAV + degraded link");
        Object.assign(match.ring,{phase:3,left:13,hold:0,closing:true,radius:18,alive:100,squads:25});
        Object.assign(a,{name:"NorthRidgePatrol",hp:18,x:p.x+125});
        tick(); await frame(); layout("gas warning");
        const bars=all(".mate u").map(n=>getComputedStyle(n).backgroundColor);
        if(bars[0]!=="rgb(255, 89, 104)" || bars[1]!=="rgb(255, 194, 83)") faults.push("low health colour "+bars);
        extra.lost=true; extra.reconnect={attempt:1,maxAttempts:4};
        tick(); await frame(); layout("reconnecting");
      }
      return faults;
    };
    return {faults,pixels,gl:gl.getError(),members:all(".mate").filter(visible).length,pills:all(".frag").filter(visible).length};
  };
`;

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const gallery=new URL("../docs/performance/blockzero-wave34b/",import.meta.url);
const capture=process.env.BZ_WAVE34B_CAPTURE==="1";

async function browser(t,errors) {
  const {output}=await build({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"34b"'},
    plugins:[{name:"hud34",resolveId:id=>id==="hud34"?"\0hud34":null,load:id=>id==="\0hud34"?entry:null}],
    build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"hud34",output:{entryFileNames:"hud.js"}}}});
  const files=new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
  const css=["style","play"].map(name=>readFileSync("src/"+name+".css","utf8")).join("\n");
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="icon" href="data:,"><style>${css}</style><body class="game"><main class="stage" data-mode="play" data-live="match">
    <canvas id="world"></canvas><div class="hudtop"><div class="tools">${iconBtn("flag","Report issue","report-issue")}${iconBtn("pause","Pause","pause")}</div></div>
    </main><script type="module" src="/hud.js"></script>`;
  const server=createServer((req,res)=>{
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/") return res.writeHead(200,{"content-type":"text/html"}).end(html);
    if(files.has(path)) return res.writeHead(200,{"content-type":"text/javascript"}).end(files.get(path));
    if(path.startsWith("/blockzero/") && existsSync("public"+path)) return res.end(readFileSync("public"+path));
    res.writeHead(404).end();
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const scratch=join(homedir(),".cache","botbento-scratch");
  mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-34b-"));
  const child=spawn(chrome,["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-dev-shm-usage","--no-first-run","--mute-audio",
    "--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","pipe"],env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let socket,id=0,stderr="";
  child.stderr.on("data",chunk=>{stderr=(stderr+chunk).slice(-1500);});
  const exited=new Promise(done=>child.once("exit",done));
  t.after(async()=>{
    if(socket?.readyState===WebSocket.OPEN) {
      send("Browser.close").catch(()=>{});
      await Promise.race([exited,delay(5000,null,{ref:false})]);
    }
    if(child.exitCode===null && !child.signalCode) { child.kill(); await exited; }
    socket?.close(); server.closeAllConnections(); server.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:250});
  });
  const portFile=join(dir,"DevToolsActivePort");
  for(let i=0;i<400 && child.exitCode===null && !child.signalCode && !existsSync(portFile);i++) await delay(75);
  assert.ok(existsSync(portFile),"Chrome failed to start. "+stderr);
  const port=readFileSync(portFile,"utf8").split("\n")[0];
  const tabs=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  socket=new WebSocket(tabs.find(tab=>tab.type==="page").webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done; socket.onerror=fail;});
  const pending=new Map();
  socket.onmessage=({data})=>{
    const m=JSON.parse(data), job=pending.get(m.id), p=m.params;
    if(m.method==="Runtime.exceptionThrown") errors.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text);
    if(m.method==="Runtime.consoleAPICalled" && p.type==="error") errors.push(p.args.map(a=>a.value??a.description).join(" "));
    if(m.method==="Network.responseReceived" && p.response.status>=400) errors.push(p.response.status+" "+p.response.url);
    if(m.method==="Network.loadingFailed" && !p.canceled) errors.push(p.errorText);
    if(job) { pending.delete(m.id); m.error?job.reject(Error(m.error.message)):job.resolve(m.result); }
  };
  function send(method,params={}) {
    const job=Promise.withResolvers(); pending.set(++id,job);
    socket.send(JSON.stringify({id,method,params})); return job.promise;
  }
  await send("Runtime.enable"); await send("Network.enable");
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if(exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  return async (width,height,mode,name)=>{
    const mobile=width<1080, proof=!!name && capture;
    await send("Emulation.setDeviceMetricsOverride",{width,height,mobile,deviceScaleFactor:1});
    await send("Emulation.setTouchEmulationEnabled",{enabled:mobile});
    const url="http://127.0.0.1:"+server.address().port+"/?mode="+mode+"&width="+width;
    await send("Page.navigate",{url});
    for(let i=0;i<150;i++) {
      await delay(50);
      if(await run(`location.href===${JSON.stringify(url)} && !!window.exercise`).catch(()=>false)) break;
    }
    const state=await run(`exercise("${mode}",${proof})`);
    if(proof) {
      const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
      mkdirSync(gallery,{recursive:true});
      writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
    }
    state.faults=await run("drawer()");
    return state;
  };
}

test("SwiftShader live HUD and hosted chat stay clear at six sizes",{skip:!chrome,timeout:360000},async t=>{
  const errors=[],run=await browser(t,errors);
  for(const [width,height,mode,proof] of [
    [1920,1080,"resurgence","hud-br-radar-squad-desktop"],
    [1920,1080,"tdm","hud-combat-feed-desktop"],
    [1280,720,"br"],[390,844,"resurgence"],[320,568,"br"],
    [844,390,"resurgence","hud-mobile-landscape-844"],[640,320,"resurgence"],
    [390,844,"tdm"],[320,568,"tdm"],[844,390,"tdm"],[640,320,"tdm"]
  ]) {
    const label=width+"x"+height+" "+mode, state=await run(width,height,mode,proof);
    t.diagnostic(label+" "+JSON.stringify(state));
    assert.equal(state.gl,0); assert.ok(state.pixels>1500);
    assert.equal(state.members,mode==="tdm"?0:3); assert.ok(state.pills>0);
    errors.push(...state.faults.map(f=>label+" "+f));
  }
  assert.deepEqual(errors,[]);
});
