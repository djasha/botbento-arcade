import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync, spawn } from "node:child_process";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { build, createServer } from "vite";
import { axle, SHINE, vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { rideReadout } from "../src/games/blockzero/hud.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch } from "../src/games/blockzero/sim.js";

const file=readFileSync(new URL("../public/blockzero/tex/vehicles.glb",import.meta.url));
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(()=>({name:"EXT_texture_webp",loadTexture:async()=>new T.Texture()}));
const decode=async()=>(await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),"")).scene;
const world=mapWorld("neorebirth"), quiet={engine(){},clink(){},dust(){}};
const start=(art,sky)=>{
  const scene=new T.Scene(), fleet=vehicleView(scene,sky,quiet,{ground:()=>0},"neorebirth",art), [car,heli]=createMatch({world,size:1}).vehicles;
  Object.assign(car,{x:0,y:0,z:0,yaw:0,team:0}); Object.assign(heli,{x:0,y:9,z:0,yaw:0,padY:0,team:0,pitch:0,roll:0});
  const step=(dt=1/60,time=0)=>fleet.update([car,heli],null,dt,time,9);
  step(0); return {scene,fleet,car,heli,step,rover:fleet.models[0],hind:fleet.models[1]};
};
const paints=root=>{ const all=new Set(); root.traverse(o=>{ if(o.isMesh && o.material.isMeshStandardMaterial) all.add(o.material); }); return [...all]; };
const points=(root,space,every=1)=>{
  root.updateWorldMatrix(true,true); const out=[], v=new T.Vector3(), back=space.matrixWorld.clone().invert();
  root.traverse(o=>{ const at=o.isMesh && o.geometry.attributes.position; for(let i=0;i<at?.count;i+=every) out.push(v.fromBufferAttribute(at,i).applyMatrix4(o.matrixWorld).applyMatrix4(back).toArray()); });
  return out;
};

test("every painted part of both hulls mirrors the sky of its own map, and lets go of it again",async()=>{
  const art=await decode(), dusk=new T.Texture(), night=new T.Texture(), a=start(art,dusk), b=start(art,night);
  for(const [view,sky] of [[a,dusk],[b,night]]) for(const [model,shine] of [[view.rover,SHINE.rover],[view.hind,SHINE.heli]]) {
    const list=paints(model.root); assert.ok(list.length>0);
    for(const m of list) { assert.equal(m.envMap,sky,m.name); assert.equal(m.envMapIntensity,shine); assert.ok(m.version>0,"uploaded once"); }
  }
  assert.ok(Object.values(SHINE).every(n=>n>=1.15 && n<=1.35));
  const before=paints(a.rover.root).map(m=>m.version); for(let i=0;i<30;i++) a.step(1/60,i/60);
  assert.deepEqual(paints(a.rover.root).map(m=>m.version),before,"no recompiles while driving");
  // The cache owns the art. A theatre must neither dirty nor free it.
  const freed=[]; art.traverse(o=>{ if(o.isMesh) { assert.equal(o.material.envMap ?? null,null); for(const x of [o.geometry,o.material]) x.addEventListener("dispose",()=>freed.push(o.name)); } });
  const own=paints(a.rover.root), gone=new Set(); for(const m of own) m.addEventListener("dispose",()=>gone.add(m));
  a.fleet.dispose();
  assert.equal(gone.size,own.length); assert.ok(own.every(m=>m.envMap===null)); assert.equal(a.fleet.coats.size,0); assert.deepEqual(freed,[]); assert.equal(a.scene.children.length,0);
  assert.ok(paints(b.rover.root).every(m=>m.envMap===night),"the other theatre keeps its own");
  b.fleet.dispose();
  const plain=start(await decode(),null); assert.ok(paints(plain.rover.root).every(m=>!m.envMap)); plain.fleet.dispose();
});

test("the lamps stay brighter than the paint around them",async()=>{
  const v=start(await decode(),new T.Texture()), paint=paints(v.rover.root).find(m=>m.name==="rover_paint");
  assert.ok(paint.emissiveMap && paint.emissiveIntensity>3);
  const d=paint.emissiveMap.image.data, lamps=[]; for(let i=0;i<d.length;i+=4) if(d[i]+d[i+1]+d[i+2]>90) lamps.push([d[i],d[i+1],d[i+2]]);
  assert.ok(lamps.some(([r,g,b])=>r>150 && g>200 && b>200),"white headlights");
  assert.ok(lamps.some(([r,g,b])=>r>150 && g>40 && g<140 && b<40),"orange turbines");
  assert.ok(lamps.some(([r,g,b])=>r>150 && g<40 && b<40),"red tail lights");
  v.fleet.dispose();
});

test("tyres, rings and rims of all four wheels turn as one and stand on the road",async()=>{
  const {car,rover,fleet,step}=start(await decode(),null);
  assert.equal(rover.wheels.length,4);
  for(const w of rover.wheels) {
    assert.ok(w.children.length && Math.abs(new T.Box3().setFromObject(w).min.y)<.02,w.name+" on the ground");
    const flat=points(w,w).map(p=>[p[1],p[2]]), [a,b]=axle(flat); assert.ok(Math.hypot(a,b)<.012,w.name+" runs true: "+[a,b]);
    let glows=false; w.traverse(o=>{ if(o.name.endsWith("rover_paint")) glows=true; }); assert.ok(glows,"the glowing ring belongs to the wheel");
  }
  // Nothing round is left behind in the body where a wheel used to be.
  rover.root.updateWorldMatrix(true,true);
  const hub=rover.wheels[0].position, stay=points(rover.shell,rover.root).filter(p=>Math.abs(p[0]-hub.x)<.1 && Math.hypot(p[1]-hub.y,p[2]-hub.z)<.2);
  assert.ok(stay.length<12,"left in the arch: "+stay.length);
  car.speed=8; for(let i=0;i<90;i++) { car.yaw+=.05; step(1/60,i/60); }
  for(const w of rover.wheels) { assert.ok(w.rotation.x<-10); assert.ok(w.position.z<0 ? w.rotation.y>.1 && w.rotation.y<=.421 : w.rotation.y===0); }
  car.hp=60; step(); const roof=new T.Box3().setFromObject(rover.shell.children[0]).max.y, bar=new T.Box3().setFromObject(rover.alarm);
  assert.ok(rover.alarm.visible && bar.min.y<roof+.02,"the alarm sits on the roof: "+bar.min.y+" / "+roof);
  fleet.dispose();
});

test("both rotors of the Hind spin about their masts without a wobble",async()=>{
  const {hind,fleet}=start(await decode(),null);
  for(const [joint,axis,flat] of [[hind.main,"y",p=>[p[0],p[2],p[1]]],[hind.tail,"x",p=>[p[1],p[2],p[0]]]]) {
    const mast=joint.parent, all=points(joint,mast).map(flat), most=Math.max(...all.map(p=>Math.hypot(p[0],p[1])));
    const [a,b]=axle(all.filter(p=>Math.hypot(p[0],p[1])>most*.5)); assert.ok(Math.hypot(a,b)<.015,"hub "+[a,b]);
    const tips=points(joint,mast).map(flat).filter(p=>Math.hypot(p[0],p[1])>most*.97);
    const height=()=>{ const h=points(joint,mast).map(flat).filter(p=>Math.hypot(p[0],p[1])>most*.97 && p[0]>most*.5).map(p=>p[2]); return h.length?h.reduce((s,n)=>s+n)/h.length:null; };
    const seen=[]; for(let i=0;i<20;i++) { joint.rotation[axis]=i*Math.PI/10; const h=height(); if(h!=null) seen.push(h); }
    assert.ok(tips.length>10 && seen.length>4 && Math.max(...seen)-Math.min(...seen)<.05,"track of the tips "+(Math.max(...seen)-Math.min(...seen)));
  }
  fleet.dispose();
});

test("the vehicle card reads speed, nitro, height, climb and when to bail out",()=>{
  const car={air:false,speed:29,boost:true,hp:500,maxHp:500}, fly={air:true,speed:-10,y:30,hp:420,maxHp:420,lift:0};
  const q=rideReadout(car); assert.deepEqual([q.name,q.kmh,q.label,q.to,q.state,q.hot,q.alert,q.hp],["TERZO MILLENNIO",104,"NITRO",1,"ON",true,"",500]);
  const slow=rideReadout({...car,speed:18,boost:false}); assert.ok(slow.to>.6 && slow.to<.64 && slow.state==="READY" && !slow.hot);
  const up=rideReadout(fly,20,8), down=rideReadout(fly,20,-4), rest=rideReadout({...fly,speed:0},0,0);
  assert.deepEqual([up.name,up.kmh,up.altitude,up.from,up.to,up.state,up.alert,up.bail],["MI-24 HIND",36,20,.5,1,"+8 M/S","GRAV-CHUTE READY",true]);
  assert.deepEqual([down.from,down.to,down.state],[.25,.5,"-4 M/S"]); assert.deepEqual([rest.alert,rest.bail,rest.from,rest.to,rest.state],["",false,.5,.5,"0 M/S"]);
  assert.equal(rideReadout(fly,4,0).bail,false,"no chute this low");
  assert.match(rideReadout({...fly,hp:80},20,0).alert,/BAIL OUT/); assert.match(rideReadout({...fly,hp:80},2,0).alert,/LAND/); assert.match(rideReadout({...car,hp:90}).alert,/EXIT/);
  assert.equal(rideReadout({...car,hp:-3}).hp,0);
});

// Browser checks, always on the processor -----------------------------------------
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const flags=["--headless","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking"];
const scratch=()=>{ const home=join(homedir(),".cache","botbento-scratch"); mkdirSync(home,{recursive:true}); return mkdtempSync(join(home,"bz-23b-")); };
const cpu=dir=>({...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""});
const SIZES=[[1920,1080,false],[1280,720,false],[390,844,true],[844,390,true]];

test("vehicle card and lobby cards never overlap, clip or overflow at four sizes",{skip:!chrome},async()=>{
  const entry=`
    import { createHud } from "/src/games/blockzero/hud.js";
    import { createLobby } from "/src/games/blockzero/lobby.js";
    import { createInput } from "/src/games/blockzero/input.js";
    import { defaultLoadout } from "/src/games/blockzero/weapons.js";
    const touch=location.hash==="#touch", root=document.querySelector("main"), $=s=>root.querySelector(s), where=innerWidth+"x"+innerHeight+" ";
    const check=(ok,name)=>{ if(!ok) throw Error(where+name); };
    const box=n=>n.getBoundingClientRect(), shown=n=>n && box(n).width>0 && box(n).height>0;
    const apart=(a,b,name)=>{ if(!shown(a)||!shown(b)) return; const p=box(a),q=box(b); check(p.right<=q.left+.5||q.right<=p.left+.5||p.bottom<=q.top+.5||q.bottom<=p.top+.5,name+" overlap "+JSON.stringify([p,q])); };
    const inside=(n,name)=>{ const p=box(n); check(p.left>=0&&p.top>=0&&p.right<=innerWidth+.5&&p.bottom<=innerHeight+.5,name+" leaves the screen"); };
    const whole=(n,name)=>{ const p=box(n); for(const c of n.querySelectorAll("*")) if(shown(c)&&!c.children.length&&c.textContent.trim()) { const q=box(c); check(q.left>=p.left-1&&q.right<=p.right+1&&q.top>=p.top-1&&q.bottom<=p.bottom+1,name+" clips "+c.textContent); } };
    const flat=name=>check(document.documentElement.scrollWidth<=innerWidth,name+" scrolls sideways");
    try {
      const canvas=document.createElement("canvas"); root.append(canvas);
      const pad={id:"Xbox",index:0,connected:true,mapping:"standard",axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,"getGamepads",{value:()=>touch?[]:[pad]});
      const input=createInput({element:canvas,settings:{keys:{}},initialDevice:touch?"touch":"kbm",onDevice:k=>hud.device(k)});
      const hud=createHud(root,{label:input.label,touch,on:{}}); hud.show(true); hud.device(touch?"touch":"kbm");
      const view={alive:true,hp:100,team:0,me:1,mode:"tdm",time:599,score:[8,9],goal:75,ranking:[],weapon:{id:"bx14",mag:4,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0};
      const card=$(".telemetry"), tick=()=>hud.update(view,.016), rider=(air,seat)=>{ const seats=[7,8,null,null]; seats[seat]=1; return {air,kind:air?"heli":"rover",seats,speed:29,boost:!air,y:41,hp:air?420:500,maxHp:air?420:500}; };
      tick(); check(!shown(card),"no card on foot");
      const devices=touch?["touch"]:["kbm","gamepad"];
      for(const device of devices) for(const air of [false,true]) for(const seat of [0,1]) for(const hurt of [false,true]) {
        if(!touch) { input.active(device,true); hud.device(device); }
        view.ride=rider(air,seat); if(hurt) view.ride.hp=40; view.seat=seat; view.above=air?41:0; view.climb=air?-8:0; tick();
        const buttons=[...root.querySelectorAll(".bz-touch button")], name=device+(air?" hind":" car")+" seat "+(seat+1)+(hurt?" hurt":"");
        if(touch) { const t=$(".bz-touch"); t.hidden=false; t.dataset.ride=seat?"rider":view.ride.kind; }
        check(shown(card),name+" card"); inside(card,name); whole(card,name); flat(name);
        for(const s of [".vitals",".match",".arsenal",".corner","canvas"]) for(const n of root.querySelectorAll(".hud "+s)) apart(card,n,name+" and "+s);
        for(const b of buttons) if(getComputedStyle(b).display!=="none") apart(card,b,name+" and "+b.textContent);
        for(const rail of root.querySelectorAll(".telemetry .rail i")) check(box(rail).width>=48,name+" bar is "+box(rail).width+" wide"); check($(".telemetry .speed b").textContent==="104","speed"); check(shown($(".telemetry .height"))===air,"height only in the air");
        check($(".telemetry .mine").textContent===String(seat+1),"own seat"); check(root.querySelectorAll(".telemetry .taken").length===2,"taken seats");
        check(shown($(".telemetry header em"))===(air||hurt),"alert"); check(card.classList.contains("critical")===hurt,"critical");
        if(!touch) { const help=$(".telemetry small"); check(help.querySelectorAll("kbd").length===(seat?3:4)&&[...help.querySelectorAll("kbd")].every(k=>k.textContent||k.dataset.glyph),"prompts"); check(help.textContent.includes(air?"Bail out":"Exit"),"way out");
          const rows=new Set([...help.children].map(u=>Math.round(box(u).top))); check(rows.size===1,name+" prompts on one line"); }
        else check(!shown($(".telemetry small")),"touch buttons name themselves");
      }
      view.ride=null; view.seat=-1; tick(); check(!shown(card)&&!$(".hud").classList.contains("driving"),"card leaves with the vehicle");
      view.ride=rider(false,0); view.seat=0; tick(); hud.round(); check(card.hidden&&!$(".hud").classList.contains("driving"),"a new round starts clean");
      input.dispose(); hud.dispose(); canvas.remove();
      const maps=[["verdantnexus","Verdant Nexus"],["neorebirth","Neo Rebirth"],["neonquay","Neon Quay"],["chromehelix","Chrome Helix"]].map(([id,name])=>({id,name,size:"mega",detail:"560×560 m"}));
      const lobby=createLobby(root,{profile:{name:"Viper",look:0,xp:0,loadout:defaultLoadout(),settings:{keys:{},graphics:"low",scale:1,fov:90},stats:{}},label:a=>({kind:"key",text:a}),maps,looks:Array.from({length:14},(_,id)=>({id,name:"Operator "+id,role:"Recon",bio:""})),on:{preview(){},change(){},play(){}}});
      lobby.open("home");
      for(const m of maps) {
        lobby.update({map:m.id}); flat("lobby "+m.id);
        for(const card of root.querySelectorAll(".feature")) { const title=card.querySelector("strong"); check(title&&title.scrollWidth<=title.clientWidth+1,"title cut "+title?.textContent); const p=box(card); check(p.left>=0&&p.right<=innerWidth,"card inside"); }
        check($(".feature.arena strong").textContent===m.name,"arena "+m.name);
      }
      // Only the two photographs with a printed label are cropped.
      const img=document.createElement("img"); $(".lobby,.bz").append(img);
      const cut=id=>{ img.dataset.arena=id; return getComputedStyle(img).objectViewBox; };
      for(const m of maps) check(cut(m.id)==="none","whole photo "+m.id); check(cut("canyonoutpost")!=="none","label cropped");
      lobby.dispose(); parent.postMessage("PASS","*");
    } catch(e) { parent.postMessage(e.stack,"*"); }`;
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"ux-test",resolveId:id=>id.endsWith("ux-test")?"\0ux-test":null,load:id=>id==="\0ux-test"?entry:null}],
    build:{write:false,lib:{entry:"ux-test",formats:["iife"],name:"UxTest"}}});
  const dir=scratch();
  try {
    writeFileSync(join(dir,"frame.html"),`<!doctype html><style>html,body{margin:0;height:100%}</style><main style="position:absolute;inset:0;overflow:hidden"></main><script>${chunk.code}</script>`);
    writeFileSync(join(dir,"index.html"),`<!doctype html><body><script>const said=[]; onmessage=e=>{ said.push(e.data); if(said.length===${SIZES.length}) document.body.textContent=said.every(s=>s==="PASS")?"ALL PASS":said.filter(s=>s!=="PASS").join("\\n"); };</script>
      ${SIZES.map(([w,h,touch])=>`<iframe width="${w}" height="${h}" style="border:0" src="frame.html${touch?"#touch":""}"></iframe>`).join("")}</body>`);
    const html=execFileSync(chrome,[...flags,"--window-size=1920,1080","--virtual-time-budget=9000","--user-data-dir="+join(dir,"user"),"--dump-dom",pathToFileURL(join(dir,"index.html")).href],{env:cpu(dir),timeout:60000,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:3e7});
    assert.match(html.slice(-2500),/<body>ALL PASS<\/body>/);
  } finally { rmSync(dir,{recursive:true,force:true,maxRetries:3}); }
});

/** A small DevTools client: no browser library is among the dependencies. */
async function open(url,dir,width,height) {
  const child=spawn(chrome,[...flags,`--window-size=${width},${height}`,"--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],{env:cpu(dir),stdio:["ignore","ignore","pipe"]});
  const socket=await new Promise((done,fail)=>{ let text=""; child.stderr.on("data",d=>{ text+=d; const m=/listening on (ws:\S+)/.exec(text); if(m) done(m[1]); }); child.once("exit",()=>fail(Error(text))); });
  const {port}=new URL(socket), [{webSocketDebuggerUrl}]=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(p=>p.type==="page");
  const ws=new WebSocket(webSocketDebuggerUrl), calls=new Map(), errors=[]; let n=0;
  await new Promise(d=>ws.addEventListener("open",d,{once:true}));
  ws.addEventListener("message",({data})=>{
    const {id,result,error,method,params:p}=JSON.parse(data);
    if(id) { const c=calls.get(id); calls.delete(id); error?c.fail(Error(error.message)):c.done(result); }
    else if(method==="Runtime.exceptionThrown") errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
    else if(method==="Runtime.consoleAPICalled" && ["error","warning","assert"].includes(p.type)) errors.push(p.args.map(a=>a.value ?? a.description).join(" "));
    // The software renderer remarks on every pixel read back. Nothing else is excused.
    else if(method==="Log.entryAdded" && ["error","warning"].includes(p.entry.level) && !/GPU stall due to ReadPixels/.test(p.entry.text)) errors.push(p.entry.text+" "+(p.entry.url ?? ""));
    else if(method==="Network.responseReceived" && p.response.status>=400) errors.push(p.response.status+" "+p.response.url);
  });
  const send=(method,params={})=>new Promise((done,fail)=>{ calls.set(++n,{done,fail}); ws.send(JSON.stringify({id:n,method,params})); });
  const run=async code=>{ const r=await send("Runtime.evaluate",{expression:code,awaitPromise:true,returnByValue:true,userGesture:true}); if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until=async(code,ms)=>{ const end=Date.now()+ms; while(!await run(code)) { if(Date.now()>end) throw Error("timed out: "+code+"\n"+errors.join("\n")); await new Promise(r=>setTimeout(r,250)); } };
  for(const domain of ["Runtime","Log","Network","Page"]) await send(domain+".enable");
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`localStorage.setItem("blockzero.profile.v1",${JSON.stringify(JSON.stringify({name:"Viper",look:8,stats:{matches:3},settings:{graphics:"low"}}))})`});
  await send("Page.navigate",{url});
  return {run,until,errors,close:()=>new Promise(d=>{ child.once("exit",d); send("Browser.close").catch(()=>{}); setTimeout(()=>child.kill("SIGKILL"),8000).unref(); })};
}
test("a live match opens out of the dark, drives and flies with a silent console",{skip:!chrome,timeout:300000},async t=>{
  const server=await createServer({server:{host:"127.0.0.1",port:0,hmr:false,watch:null},logLevel:"error"}); await server.listen(); t.after(()=>server.close());
  const dir=scratch(); let page;
  t.after(async()=>{ await page?.close(); rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300}); });
  page=await open(server.resolvedUrls.local[0]+"?game=blockzero",dir,960,540);
  await page.until(`(globalThis.bz=document.querySelector(".stage")?.blockzero)?.state==="lobby"`,120000);
  await page.run(`globalThis.white=0; globalThis.dark=false; globalThis.look=()=>{ white=Math.max(white,bz.theatre?.post?.uniforms.uFlash.value ?? 0); const v=document.querySelector(".bz-veil"); if(bz.state==="match" && !v.hidden) dark=true; requestAnimationFrame(look); }; look(); void bz.start({map:"neorebirth",mode:"tdm",difficulty:"standard"});`);
  await page.until(`bz.state==="match"`,150000);
  await page.run(`globalThis.frames=n=>new Promise(d=>{ const f=()=>n--?requestAnimationFrame(f):d(); f(); }); frames(6)`);
  assert.deepEqual(await page.run(`[white,dark]`),[0,true],"a dark lift, never a white flash");
  await page.until(`document.querySelector(".bz-veil").hidden`,20000);
  for(const i of [0,1]) {
    const seen=await page.run(`(async()=>{ const m=bz.match, p=m.byId(bz.theatre.viewer), v=m.vehicles[${i}]; for(const q of m.list) if(q!==p) q.brain=null; if(p.ride) m.fleet.exit(p);
      if(v.air) v.y+=12; Object.assign(p,{x:v.x+3,y:v.y,z:v.z,shield:99,wait:0}); m.fleet.request(p,1); await frames(4);
      const sky=bz.theatre.map.environment, model=bz.theatre.fleet.models[${i}]; let painted=0, bound=0; model.root.traverse(o=>{ if(o.isMesh && o.material.isMeshStandardMaterial) { painted++; if(sky && o.material.envMap===sky && o.material.envMapIntensity>=1.15) bound++; } });
      const card=document.querySelector(".telemetry"); return {ride:p.ride===v,painted,bound,card:!card.hidden,name:card.querySelector("strong").textContent,air:card.classList.contains("air")}; })()`);
    assert.ok(seen.ride && seen.card,JSON.stringify(seen)); assert.equal(seen.name,i?"MI-24 HIND":"TERZO MILLENNIO"); assert.equal(seen.air,!!i);
    assert.ok(seen.painted>2); assert.equal(seen.bound,seen.painted);
  }
  assert.deepEqual([...new Set(page.errors)],[]);
});
