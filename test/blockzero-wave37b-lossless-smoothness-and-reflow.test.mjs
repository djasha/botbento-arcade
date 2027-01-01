import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import * as THREE from "three";
import {build} from "vite";
import {iconBtn} from "../src/icons.js";
import {radarWatch} from "../src/games/blockzero/hud.js";
import {detailLighting} from "../src/games/blockzero/quality.js";

// Radar ------------------------------------------------------------------------
test("the radar is drawn again for anything that shows, and only for that",()=>{
  const r={x:0,z:0,yaw:Math.PI-.004,scale:6,walls:[],allies:[{x:1,z:1,yaw:0}],enemies:[],vehicles:[{x:5,z:5,yaw:0,hp:100,team:null}],zone:{x:0,z:0,r:4,owner:-1,contested:false},pings:[]};
  const watch=radarWatch(), drops=[], look=(uav=false)=>watch.changed(r,0,uav,drops);
  assert.equal(look(),true,"the first picture"); assert.equal(look(),false);
  const same=(change,label)=>{ change(); assert.equal(look(),false,label); }, differs=(change,label)=>{ change(); assert.equal(look(),true,label); assert.equal(look(),false,label+" once"); };
  same(()=>{r.x=.14;},"14 cm"); differs(()=>{r.x=.16;},"16 cm");
  // Creeping adds up against the picture on the screen, not against the last frame.
  let drawn=0; for(let i=0;i<100;i++) { r.z+=.01; if(look()) drawn++; } assert.equal(drawn,6);
  same(()=>{r.yaw=-Math.PI+.004;},"half a degree across the seam"); differs(()=>{r.yaw=-Math.PI+.03;},"a turn");
  same(()=>{r.allies[0].yaw=.014;},"an ally breathes"); differs(()=>{r.allies[0].x+=.2;},"an ally walks"); differs(()=>{r.allies.push({x:9,z:9,yaw:0});},"an ally more");
  differs(()=>{r.enemies.push({x:3,z:3});},"a contact"); differs(()=>{r.enemies.length=0;},"a contact lost");
  differs(()=>{r.vehicles[0].hp=0;},"a wreck"); same(()=>{r.vehicles[0].x=90;},"a wreck is not shown"); differs(()=>{r.vehicles[0].hp=9;},"a new hull");
  differs(()=>{r.vehicles[0].team=1;},"a driver"); differs(()=>{r.zone.contested=true;},"contested"); differs(()=>{r.zone.owner=0;},"taken");
  same(()=>{r.zone.r=4.1;},"the ring by 10 cm"); differs(()=>{r.zone.r=4.3;},"the ring"); differs(()=>{r.zone=null;},"no zone"); differs(()=>{r.walls=[0,0,1,1];},"other walls");
  // What pulses is drawn every time, and once more to take it away.
  const pulses=(on,off,label)=>{ on(); for(let i=0;i<3;i++) assert.equal(look(),true,label); off(); assert.equal(look(),true,label+" leaves"); assert.equal(look(),false); };
  pulses(()=>r.pings.push({x:1,z:1}),()=>{r.pings.length=0;},"a ping"); pulses(()=>drops.push({x:1,z:1,state:"landed"}),()=>{drops[0].state="claimed";},"a crate"); pulses(()=>{r.call={x:1,z:1};},()=>{r.call=null;},"a call");
  for(let i=0;i<3;i++) assert.equal(look(true),true,"the beam"); assert.equal(look(),true); assert.equal(look(),false);
  for(let i=0;i<120;i++) r.allies.push({x:i,z:i,yaw:0}); assert.equal(look(),true); assert.equal(look(),false,"a hundred more fit");
  watch.forget(); assert.equal(look(),true,"a new match");
});

// Shadows ----------------------------------------------------------------------
function cascades(t) {
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(75,16/9,.05,900), group=new THREE.Group(), sun=new THREE.DirectionalLight();
  sun.castShadow=true; scene.add(group); group.add(sun);
  const detail=detailLighting(scene,camera,{group,sun,sunDir:new THREE.Vector3(1,2,1).normalize()},false);
  t.after(()=>detail.dispose());
  const [near,far]=group.children.filter(c=>c.isDirectionalLight && c!==sun).map(l=>l.shadow);
  const frame=(change)=>{
    change?.(); camera.updateMatrixWorld(); detail.update();
    const drawn=(near.needsUpdate?"N":"-")+(far.needsUpdate?"F":"-"); near.needsUpdate=far.needsUpdate=false; return drawn;
  };
  return {scene,camera,sun,frame};
}
test("near shadows follow every moving frame, far ones every other, and nothing waits that would show",t=>{
  const {scene,camera,sun,frame}=cascades(t), creep=()=>{ camera.position.x+=.05; };
  assert.equal(frame(),"NF","first frame"); frame(); assert.equal(frame(),"--","at rest");
  assert.equal(frame(creep),"NF","setting off");
  const walk=Array.from({length:60},()=>frame(creep));
  assert.ok(walk.every(d=>d[0]==="N"),"near every frame");
  assert.equal(walk.filter(d=>d[1]==="F").length,30,"half of the far maps"); assert.ok(!walk.join(" ").includes("N- N-"),"never two held in a row");
  assert.equal(frame(),"NF","the last step is not left behind"); assert.equal(frame(),"--");
  // Steps too wide to hold.
  frame(creep); for(let i=0;i<6;i++) assert.equal(frame(()=>{camera.position.z+=.36;}),"NF","a fast vehicle");
  for(let i=0;i<6;i++) assert.equal(frame(()=>{camera.rotation.y+=.051;}),"NF","a flick");
  const settle=()=>{ frame(); frame(); frame(creep); };
  settle(); assert.equal(frame(()=>{camera.rotation.y+=.02;}),"N-","a slow look");
  for(const [label,change] of [["lens",()=>{camera.fov=50;camera.updateProjectionMatrix();}],["layers",()=>camera.layers.toggle(1)],["asked for",()=>{sun.shadow.needsUpdate=true;}]]) {
    settle(); assert.equal(frame(()=>{creep();change();}),"NF",label+" on a frame that would be held");
  }
  // Something else moves in a still view: both, as before.
  frame(); frame(); const grenade=new THREE.Mesh(); grenade.castShadow=true; scene.add(grenade);
  for(let i=0;i<4;i++) assert.equal(frame(),"NF","a caster in a still view");
  scene.remove(grenade); assert.equal(frame(),"NF"); assert.equal(frame(),"--");
});

// Render scale -----------------------------------------------------------------
async function controller() {
  const plain=readFileSync(new URL("../src/scene.js",import.meta.url),"utf8").replace(/^import .* from .*;$/gm,"").replace(/import\.meta\.glob\([^)]*\)/,"{}");
  return (await import("data:text/javascript,"+encodeURIComponent(plain))).resolutionScale;
}
/** Seconds and scales of every resize of a machine whose frame takes load(scale,time). */
function drive(sample,load,seconds,scale=1) {
  const steps=[];
  for(let time=0;time<seconds;) { const dt=load(scale,time); time+=dt; const next=sample(dt,1/120); if(next) { steps.push([time,next]); scale=next; } }
  return {scale,steps};
}
test("heavy lag is answered within a second and the picture comes all the way back",async t=>{
  const resolutionScale=await controller();
  for(const aim of [0,1/60]) for(const load of [1/40,1/30,1/20]) {
    const sample=resolutionScale(false); if(aim) sample.aim(aim);
    const {steps}=drive(sample,()=>load,6);
    t.diagnostic((1/load)+" fps: "+steps.map(([at,to])=>to+" at "+at.toFixed(2)+" s").join(", "));
    assert.ok(steps[0][0]<.5 && steps[1][0]<=1); assert.deepEqual(steps.map(s=>s[1]),[.9,.8,.7]); assert.ok(steps[2][0]<1.4);
    const back=drive(sample,()=>1/60,60,.7); assert.equal(back.scale,1);
    assert.ok(back.steps.every(([,to],i)=>!i || to>back.steps[i-1][1]),"only up"); assert.ok(back.steps.at(-1)[0]<17,"back after "+back.steps.at(-1)[0]);
  }
  // Lag that starts in the middle of good frames still gets its first answer within .8 s.
  for(let start=3;start<4.3;start+=.1) {
    const {steps}=drive(resolutionScale(false),(_,at)=>at<start?1/60:1/28,start+3);
    assert.ok(steps[0][0]>start && steps[0][0]-start<.85,"after "+(steps[0][0]-start)); assert.ok(steps[2][0]-start<1.7);
  }
});
test("heavy lag never makes the scale swing and hitches never count",async()=>{
  const resolutionScale=await controller();
  // Double frames above .82, clean ones below: every climb must cost less and come later.
  const sample=resolutionScale(false); sample.aim(1/60);
  const {scale,steps}=drive(sample,now=>now>.82?1/30:1/60,600);
  assert.ok(Math.abs(scale-.8)<.051); const late=steps.filter(([at])=>at>120); assert.ok(steps.length<40 && late.length<=24,steps.length+" resizes, "+late.length+" late");
  for(const [period,hitch] of [[1,.09],[.5,.05]]) {
    let next=period; const calm=drive(resolutionScale(false),(_,at)=>{ if(at<next) return 1/60; next+=period; return hitch; },30);
    assert.ok(calm.steps.every(([,to],i,all)=>Math.abs(to-(i?all[i-1][1]:1))<.101));
  }
  const lone=resolutionScale(false); let when=5; assert.equal(drive(lone,(_,at)=>{ if(at<when) return 1/60; when+=5; return .09; },60).steps.length,0);
});

// The live HUD -------------------------------------------------------------------
// The real match, theatre, feed, HUD and touch controls in SwiftShader. BZ_WAVE37B_CAPTURE=1 exports the two proofs.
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
  let reads=0, draws=0;
  const rect=Element.prototype.getBoundingClientRect, clear=CanvasRenderingContext2D.prototype.clearRect, box=n=>rect.call(n);
  Element.prototype.getBoundingClientRect=function() { reads++; return rect.call(this); };
  CanvasRenderingContext2D.prototype.clearRect=function(...a) { if(this.canvas.closest(".sweep")) draws++; return clear.apply(this,a); };
  const seen=n=>n && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(a,b)=>a.right>b.left+.5 && a.left<b.right-.5 && a.top<b.bottom-.5 && a.bottom>b.top+.5;
  const faults=new Set(), check=(ok,label)=>{ if(!ok) faults.add(label); };
  const SOLID=".match,.sweep,.mate,.frag,.net,.ring-strip,.vitals,.arsenal,.talk,.corner button,.bz-touch button,.hudtop button,.medal,.multi,.line-banner,.storm,.supply-toast";
  const painted=n=>n.classList.contains("edge")?[box(n.querySelector("i")),box(n.querySelector("span"))]:[box(n)];
  function layout(where) {
    const solid=all(SOLID).filter(seen), marks=all(".ping").filter(seen);
    for(const n of marks) for(const a of painted(n)) {
      check(a.left>=0 && a.right<=innerWidth && a.top>=0 && a.bottom<=innerHeight,where+": a ping leaves the screen");
      for(const o of solid) check(!meet(a,box(o)),where+": "+n.className+" meets "+(o.dataset.action||o.id||o.className)+" "+[a,box(o)].map(r=>[r.left,r.top,r.right,r.bottom].map(Math.round)).join(" | "));
    }
    for(const n of [document.documentElement,document.body,root]) check(n.scrollWidth<=n.clientWidth,where+": overflow of "+(n.scrollWidth-n.clientWidth)+" px");
    return marks.length;
  }
  const SPOT={neonquay:[-17.84,0,2.49,-4.16,2.4,-2.06],verdantnexus:[90,0,110,60,1.1,111.2]};

  window.begin=async (map,full)=>{
    const world=mapWorld(map), gl=canvas.getContext("webgl2",{powerPreference:"low-power",preserveDrawingBuffer:true});
    const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    if(!device.includes("SwiftShader")) throw Error(device);
    const settings={overlay:true,graphics:"high",shadows:true,aa:"smaa",bloom:true,fov:85,keys:{},motion:true};
    const stage={scene:new T.Scene(),camera:new T.PerspectiveCamera(60,innerWidth/innerHeight,.05,900),setDraw(){}}, camera=stage.camera;
    const loadout={primary:"bx14",secondary:"m9",builds:{bx14:{optic:"holo"}}};
    let art,pack;
    if(full) {
      const renderer=stage.renderer=new T.WebGLRenderer({canvas,context:gl});
      renderer.setSize(innerWidth,innerHeight); renderer.shadowMap.type=T.PCFShadowMap;
      setArtBudget("high"); [art,pack]=await Promise.all([loadMapArt(map,world.manifest),prepareAssets(loadout)]);
    }
    const theatre=createTheatre({world,stage,art,pack,lighting,high:full,settings});
    const roster=["Viper","Nova","Atlas","Echo","Rook","Jett","Frost","Flint","Sable","Ghost","Onyx","Mako"].map((name,id)=>({id,name,bot:false,loadout}));
    const match=createMatch({world,mode:"tdm",roster,seed:37}), p=match.list[0];
    match.step();
    const [x,y,z,tx,ty,tz]=SPOT[map], ahead=Math.atan2(x-tx,z-tz);
    Object.assign(p,{x,y,z,yaw:ahead,pitch:Math.atan2(ty-y-1.6,Math.hypot(x-tx,z-tz)),hp:82,shield:0});
    // Two of the squad and two of the others in view, near and far, seated on the ground there.
    const place=(q,side,depth,yaw)=>{
      const sx=x-Math.sin(ahead)*depth+Math.cos(ahead)*side, sz=z-Math.cos(ahead)*depth-Math.sin(ahead)*side;
      Object.assign(q,{x:sx,z:sz,y:Math.max(0,world.collision.ground(sx,y+1,sz,.3,2,false)),yaw,shield:0});
    };
    const mates=match.list.filter(q=>q!==p && q.team===p.team), foes=match.list.filter(q=>q.team!==p.team);
    if(full) { place(mates[0],-2.6,7.5,ahead+.5); place(mates[1],3.4,13,ahead-.4); place(foes[0],-1.5,27,ahead+2.6); place(foes[1],6,34,ahead+3.4); }
    for(const q of match.list) q.shield=0;
    theatre.attach(match,p.id); theatre.post?.resize();
    if(full) await theatre.map.details.start?.();
    const look={yaw:p.yaw,pitch:p.pitch}, render=dt=>{ theatre.capture(); theatre.render(dt,{mode:"play",look}); if(full) theatre.post(); };
    for(let i=0;i<(full?3:20);i++) render(full?.15:1/60);
    const input=createInput({element:canvas,settings,initialDevice:touch?"touch":"kbm"});
    const hud=createHud(root,{label:input.label,touch});
    hud.show(true); hud.device(input.device);
    const feed=createFeed({theatre,hud,manifest:world.manifest,settings});
    const extra={camera,online:true,device:input.device,ping:38,telemetry:{rttMs:38,jitterMs:4,quality:"excellent",packetLossPct:0}};
    const tick=(dt=1/60)=>feed.update(dt,extra), pings=theatre.activePings=[], ray=new T.Vector3();
    function call(kind,sx,sy,distance) {
      ray.set(sx*2-1,1-sy*2,.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(distance).add(camera.position);
      pings.push({x:ray.x,y:ray.y,z:ray.z,kind,distance,alpha:1,screen:{}});
    }
    function behind(kind) { const b=new T.Vector3(18,2,30).applyQuaternion(camera.quaternion).add(camera.position); pings.push({x:b.x,y:b.y,z:b.z,kind,distance:35,alpha:1,screen:{}}); }
    tick(); await document.fonts.ready; await frame(); await frame();
    const play=async n=>{ const from=[reads,draws]; for(let i=0;i<n;i++) { tick(); await frame(); } return {reads:reads-from[0],draws:draws-from[1]}; };
    /** One change: what the very next tick reads, and whether the marks are clear of it as soon as it is painted. */
    const moved=async (label,change)=>{ const from=reads; await change(); tick(); const now=reads-from; await frame(); await frame(); layout(label); await play(40); layout(label+", later"); return now; };
    Object.assign(window,{game:{T,match,p,theatre,hud,feed,stage,camera,look,render,tick,play,moved,call,behind,pings,frame,layout,settings,gl,counts:()=>({reads,draws})}});
  };

  // The HUD on its own: how often it asks for the layout and uploads the radar.
  window.measure=async ()=>{
    const {hud,p,play,moved,call,behind,pings,theatre,frame,layout,tick}=window.game, out={};
    await play(40); out.still=await play(120);
    // A walk and a turn, without a ping: the radar alone.
    let from=draws; for(let i=0;i<120;i++) { theatre.ear.yaw+=.02; tick(); } out.turning=draws-from; await play(5);
    p.uav=9; await play(5); from=draws; for(let i=0;i<120;i++) tick(); out.beam=draws-from; p.uav=0; await play(8);
    call("move",.38,.47,42); call("vehicle",.66,.42,58); call("danger",.5,.56,31); behind("move");
    await play(45); out.marks=layout("steady"); out.steady=await play(120); layout("steady, later");
    out.touched=(r=>r)(await moved("the same again",()=>{ for(const n of all(".bz-buy,.sweep,.vitals")) n.hidden=n.hidden; }));
    out.kill=await moved("a kill",()=>hud.event({type:"kill",id:4,target:7,weapon:"bx14"}));
    out.supply=await moved("a notice",()=>hud.event({type:"supplyInbound"}));
    out.after=await play(120);
    out.button=touch?await moved("no reload button",()=>{ $('.bz-touch [data-action="reload"]').hidden=true; }):0;
    from=reads; $(".vitals").style.width="46%"; tick(); await frame(); await frame(); out.grown=reads-from; layout("a wider panel"); $(".vitals").style.width="";
    // The kill line and the notice have run out by then.
    tick(6); await play(90); layout("empty again"); out.end=await play(120);
    return {...out,faults:[...faults]};
  };
  // After the page changed its size.
  window.resized=async from=>{
    const {play,camera,layout,tick,frame}=window.game;
    camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    tick(); await frame(); tick(); await frame(); const read=reads-from; layout("resized");
    await play(40); const still=await play(120); layout("resized, later");
    return {read,still,faults:[...faults]};
  };
  // The whole picture with its art: shadow maps over a walk, then the view for the proof.
  window.live=async map=>{
    const {theatre,stage,camera,look,p,render,tick,play,call,behind,hud,frame,layout,gl}=window.game, renderer=stage.renderer;
    const maps=new Map(), lights=[]; stage.scene.traverse(o=>{ if(o.isDirectionalLight && o.visible && o.shadow?.autoUpdate===false) lights.push(o); });
    for(const l of lights) { const update=l.shadow.updateMatrices; maps.set(l,0); l.shadow.updateMatrices=function(...a) { maps.set(l,maps.get(l)+1); return update.apply(this,a); }; }
    const calls=[], home={x:p.x,z:p.z,yaw:look.yaw}, FRAMES=14;
    for(let i=0;i<FRAMES;i++) { look.yaw+=i<FRAMES/2?.006:-.006; render(1/60); tick(); calls.push(renderer.info.render.calls); await frame(); }
    // A frame that held its far map, beside the same view with both maps fresh.
    const size=innerWidth*innerHeight*4, pixels=()=>{ const out=new Uint8Array(size); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(0,0,innerWidth,innerHeight,gl.RGBA,gl.UNSIGNED_BYTE,out); return out; };
    const [nearMap,farMap]=maps.keys(); let held=null, pops=0, tries=0;
    while(!held && tries++<6) { const before=[maps.get(nearMap),maps.get(farMap)]; look.yaw+=.006; render(1/60); if(maps.get(nearMap)>before[0] && maps.get(farMap)===before[1]) held=pixels(); }
    if(held) { const before=maps.get(farMap); render(0); check(maps.get(farMap)>before,"a still view is brought up to date"); const fresh=pixels(); for(let i=0;i<size;i+=4) if(Math.abs(held[i]-fresh[i])+Math.abs(held[i+1]-fresh[i+1])+Math.abs(held[i+2]-fresh[i+2])>24) pops++; }
    check(held,"a held far map");
    const shadows=[...maps.values()], pop=pops/(size/4);
    Object.assign(look,{yaw:home.yaw}); render(1/60); render(0);
    for(const [id,to,weapon] of [[4,7,"bx14"],[8,5,"longbow"]]) hud.event({type:"kill",id,target:to,weapon});
    for(const c of map==="neonquay"?[["move",.33,.47],["vehicle",.64,.38],["danger",.43,.55]]:[["move",.34,.5],["vehicle",.67,.42],["danger",.56,.55]]) call(...c,c[0]==="danger"?27:42);
    behind("vehicle");
    await play(30); const steady=await play(60); render(1/60); render(0); tick(); await frame();
    const marks=layout(map);
    return {shadows,pop,calls,steady,marks,gl:gl.getError(),faults:[...faults]};
  };
`;

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const gallery=new URL("../docs/performance/blockzero-wave37b/",import.meta.url);
const capture=process.env.BZ_WAVE37B_CAPTURE==="1";
const bundle=()=>build({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"37b"'},
  plugins:[{name:"smooth37",resolveId:id=>id==="smooth37"?"\0smooth37":null,load:id=>id==="\0smooth37"?entry:null}],
  build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"smooth37",output:{entryFileNames:"smooth.js"}}}});

async function browser(t,errors) {
  const {output}=await bundle(), files=new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
  const css=["style","play"].map(name=>readFileSync("src/"+name+".css","utf8")).join("\n");
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="icon" href="data:,"><style>${css}</style><body class="game"><main class="stage" data-mode="play" data-live="match">
    <canvas id="world"></canvas><div class="hudtop"><div class="tools">${iconBtn("flag","Report issue","report-issue")}${iconBtn("pause","Pause","pause")}</div></div>
    </main><script type="module" src="/smooth.js"></script>`;
  const server=createServer((req,res)=>{
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/") return res.writeHead(200,{"content-type":"text/html"}).end(html);
    if(files.has(path)) return res.writeHead(200,{"content-type":"text/javascript"}).end(files.get(path));
    if(path.startsWith("/blockzero/") && existsSync("public"+path)) return res.end(readFileSync("public"+path));
    res.writeHead(404).end();
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const scratch=join(homedir(),".cache","botbento-scratch"); mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-37b-"));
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
  let visit=0;
  async function open(width,height,map,full) {
    await size(width,height);
    const url="http://127.0.0.1:"+server.address().port+"/?visit="+ ++visit;
    await send("Page.navigate",{url});
    for(let i=0;i<150;i++) { await delay(50); if(await run(`location.href===${JSON.stringify(url)} && !!window.begin`).catch(()=>false)) break; }
    await run(`begin("${map}",${full})`);
  }
  async function shoot(name) {
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
    mkdirSync(gallery,{recursive:true}); writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
  }
  return {run,size,open,shoot};
}

test("SwiftShader: a steady fight reads no layout, a change is read at once, and no ping ever lies on a panel",{skip:!chrome,timeout:300000},async t=>{
  const errors=[], {run,size,open}=await browser(t,errors);
  for(const [width,height,w2,h2] of [[1920,1080,1280,720],[844,390,640,320],[390,844,320,568]]) {
    await open(width,height,"neonquay",false);
    const s=await run("measure()"), label=width+"x"+height;
    const before=await run("game.counts().reads"); await size(w2,h2); const r=await run(`resized(${before})`);
    t.diagnostic(label+" "+JSON.stringify({...s,faults:s.faults.length,resized:{...r,faults:r.faults.length}}));
    assert.deepEqual([...errors,...s.faults,...r.faults],[],label);
    assert.equal(s.marks,4);
    for(const key of ["still","steady","after","end"]) assert.equal(s[key].reads,0,label+" "+key+": layout reads in 120 frames");
    assert.equal(r.still.reads,0,"and none once the new size is known"); assert.equal(s.touched,0,"writing a flag that stands is no change");
    assert.ok(s.kill>0 && s.supply>0 && s.grown>0 && r.read>0,"a line, a notice, a wider panel and a new size are measured in the same frame");
    if(width<1080) assert.ok(s.button>0,"a thumb button that left");
    assert.equal(s.still.draws,0,"nothing moves, nothing is uploaded"); assert.ok(Math.abs(s.turning-40)<=1,"20 Hz while turning: "+s.turning);
    assert.ok(Math.abs(s.steady.draws-40)<=1,"a pulse runs at 20 Hz: "+s.steady.draws); assert.ok(Math.abs(s.beam-60)<=1,"the recon beam keeps its 30: "+s.beam);
  }
});

const proofs={verdantnexus:"verdantnexus-csm-shadows-and-pings",neonquay:"neonquay-smooth-hud-combat"};
for(const [map,name] of Object.entries(proofs)) test("SwiftShader: live 1080p match on "+map,{skip:!chrome,timeout:300000},async t=>{
  const errors=[], {run,open,shoot}=await browser(t,errors);
  await open(1920,1080,map,true);
  const s=await run(`live("${map}")`);
  if(capture) await shoot(name);
  t.diagnostic(JSON.stringify(s));
  assert.deepEqual([...errors,...s.faults],[]); assert.equal(s.gl,0); assert.equal(s.marks,4);
  assert.equal(s.steady.reads,0,"layout reads in 60 frames with four pings");
  const [near,far]=s.shadows; assert.equal(s.shadows.length,2);
  assert.ok(near>=14 && far<near && far>=near/2,"near "+near+", far "+far);
  assert.ok(s.pop<.0005,"pixels that differ while a far map is held: "+s.pop);
});

test("both proofs ship at 1920x1080",()=>{
  for(const name of Object.values(proofs)) {
    const file=readFileSync(new URL(name+".webp",gallery));
    assert.equal(file.toString("latin1",8,12),"WEBP"); assert.ok(file.length>40000,name);
    const kind=file.toString("latin1",12,16);
    assert.deepEqual(kind==="VP8 "?[file.readUInt16LE(26)&16383,file.readUInt16LE(28)&16383]:kind==="VP8X"?[file.readUIntLE(24,3)+1,file.readUIntLE(27,3)+1]:null,[1920,1080],name);
  }
});
