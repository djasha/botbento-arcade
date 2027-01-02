// Wave 40B: the vitality plate, the weapon dock, the score wings and the vehicle glass, driven inside the built
// /blockzero.html on the processor. Run after npm run build. BZ_WAVE40B_CAPTURE=1 writes the three proofs.
import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {rm} from "node:fs/promises";
import {homedir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {preview} from "vite";
import {ammoState,poseOf} from "../src/games/blockzero/hud.js";
import {PROFILE_KEY,fromRemote} from "../src/games/blockzero/profile.js";
import {WEAPONS} from "../src/games/blockzero/weapons.js";

test("a magazine is low in its last quarter, then empty, and out of the gun while it is changed",()=>{
  for(const {mag:size} of Object.values(WEAPONS)) {
    assert.equal(ammoState({mag:size,size,reloading:0}),"");
    assert.equal(ammoState({mag:Math.floor(size/4)+1,size,reloading:0}),"","over a quarter of "+size);
    if(size>=4) assert.equal(ammoState({mag:Math.floor(size/4),size,reloading:0}),"LOW","a quarter of "+size);
    assert.equal(ammoState({mag:0,size,reloading:0}),"EMPTY"); assert.equal(ammoState({mag:0,size,reloading:.4}),"RELOAD");
  }
});

test("the stance sign reads the body, and a hop off a kerb is no flight",()=>{
  const stand={grounded:true,air:0,slide:0,crouch:false,sprint:0};
  for(const [change,wanted] of [[{},"STAND"],[{sprint:1},"SPRINT"],[{crouch:true},"CROUCH"],[{slide:.4,crouch:true},"SLIDE"],[{grounded:false,air:.1},"STAND"],[{grounded:false,air:.6},"AIRBORNE"],[{chute:true},"AIRBORNE"],[{sky:true},"AIRBORNE"]])
    assert.equal(poseOf({...stand,...change}),wanted,JSON.stringify(change));
});

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const skip=!chrome || !existsSync("dist/blockzero.html");
const gallery=new URL("../docs/performance/blockzero-wave40b/",import.meta.url), capture=process.env.BZ_WAVE40B_CAPTURE==="1";

async function browser(t,errors) {
  const server=await preview({preview:{host:"127.0.0.1",port:0},logLevel:"error"});
  const scratch=join(homedir(),".cache","botbento-scratch"); mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-40b-")), pending=new Map();
  const child=spawn(chrome,["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking",
    "--disable-extensions","--mute-audio","--remote-debugging-pipe","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","ignore","pipe","pipe"],env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let buffer="", sequence=0, sessionId;
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence; pending.set(id,{resolve,reject});
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+"\0");
  });
  child.stdio[4].setEncoding("utf8").on("data",chunk=>{
    const messages=(buffer+chunk).split("\0"); buffer=messages.pop();
    for(const message of messages) {
      const {id,method,params:p,result,error}=JSON.parse(message), job=pending.get(id);
      if(method==="Runtime.exceptionThrown") errors.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text);
      if(method==="Runtime.consoleAPICalled" && p.type==="error") errors.push(p.args.map(a=>a.value??a.description).join(" "));
      if(method==="Log.entryAdded" && (p.entry.level==="error" || /GL_INVALID|WebGL: (?:INVALID|OUT_OF_MEMORY|CONTEXT_LOST)/i.test(p.entry.text))) errors.push(p.entry.text);
      if(method==="Network.responseReceived" && p.response.status>=400) errors.push(p.response.status+" "+p.response.url);
      if(job) { pending.delete(id); error?job.reject(Error(error.message)):job.resolve(result); }
    }
  });
  const exited=new Promise(done=>child.once("exit",()=>{ for(const job of pending.values()) job.reject(Error("Chrome exited")); done(); }));
  t.after(async()=>{
    const timer=setTimeout(()=>child.kill(),5000);
    sessionId=undefined; if(child.exitCode===null) void send("Browser.close").catch(()=>{});
    await exited; clearTimeout(timer); await server.close();
    await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  });
  const page=(await send("Target.getTargets")).targetInfos.find(target=>target.type==="page");
  ({sessionId}=await send("Target.attachToTarget",{targetId:page.targetId,flatten:true}));
  for(const domain of ["Page","Network","Log","Runtime","Performance"]) await send(domain+".enable");
  await send("Emulation.setFocusEmulationEnabled",{enabled:true});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if(exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  async function until(expression,ms=120000) {
    for(const end=Date.now()+ms;Date.now()<end;await delay(80)) { assert.deepEqual(errors,[]); if(await run(expression).catch(()=>false)) return; }
    throw Error("timed out: "+expression);
  }
  let saved;
  /** A fresh page at this size: the thumb buttons belong to the page that is opened with a finger. */
  async function open(width,height,graphics="low") {
    const touch=width<1000;
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:touch}); await send("Emulation.setTouchEmulationEnabled",{enabled:touch});
    if(saved) await send("Page.removeScriptToEvaluateOnNewDocument",{identifier:saved});
    const profile={...fromRemote(null,{name:"Raven",settings:{master:0,graphics}}),look:8,xp:6500,stats:{matches:3}};
    ({identifier:saved}=await send("Page.addScriptToEvaluateOnNewDocument",{source:`localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify(profile))}); (${gate})()`}));
    await send("Page.navigate",{url:server.resolvedUrls.local[0]+"blockzero.html?"+width+"x"+height});
    await until('!!document.querySelector(".stage")?.blockzero?.lobby');
    await run(`(${bench})(${touch})`);
  }
  /** Deploys, then holds the game's own frames and keeps the picture it last handed to the HUD. */
  async function deploy(mode,map="neorebirth") {
    await run(`(async()=>{ thaw(); if(game.state==="match") game.open(); await game.start({mode:"${mode}",map:"${map}"}); })()`);
    await until('game.state==="match" && !!game.hud && !game.hud.el.hidden');
    await run("game.match.byId(0).spawned-=12; hold()");   // the longest thing the loadout button says
  }
  const layouts=async()=>(await send("Performance.getMetrics")).metrics.find(m=>m.name==="LayoutCount").value;
  const calm=on=>send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:on?"reduce":"no-preference"}]});
  async function shoot(name) {
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:94});
    mkdirSync(gallery,{recursive:true}); writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
  }
  return {send,run,until,open,deploy,layouts,calm,shoot};
}

/** In the page before its first script: frames that can be held, and a count of everything that reads the layout. */
function gate() {
  const real=window.requestAnimationFrame.bind(window), queue=[]; let shut=false;
  window.requestAnimationFrame=f=>shut?(queue.push(f),0):real(f);
  window.paint=()=>new Promise(r=>real(()=>real(r)));
  window.frame=()=>new Promise(r=>real(r));
  window.freeze=on=>{ shut=on; if(!on) for(const f of queue.splice(0)) real(f); };
  window.reads=0;
  const rect=Element.prototype.getBoundingClientRect; window.box=n=>rect.call(n);
  Element.prototype.getBoundingClientRect=function(){ window.reads++; return rect.call(this); };
  for(const [owner,names] of [[HTMLElement.prototype,["offsetWidth","offsetHeight","offsetLeft","offsetTop"]],[Element.prototype,["clientWidth","clientHeight","scrollWidth","scrollHeight"]]])
    for(const name of names) {
      const d=Object.getOwnPropertyDescriptor(owner,name);
      window["raw_"+name]=n=>d.get.call(n);
      Object.defineProperty(owner,name,{...d,get(){ window.reads++; return d.get.call(this); }});
    }
}

/** The bench: hold() takes the live view, show() changes a copy of it and hands it to the real HUD. */
function bench(touch) {
  window.game=document.querySelector(".stage").blockzero; let update,base;
  const one=window.one=s=>game.hud.el.querySelector(s), all=s=>[...document.querySelectorAll(s)];
  window.hold=async()=>{
    game.input.active?.(touch?"touch":"kbm",true);
    const hud=game.hud; let seen=0; update=hud.update;
    await new Promise(done=>{ hud.update=(v,dt)=>{ update(v,dt); base=v; if(++seen===4) done(); }; });
    freeze(true); await paint(); hud.update=()=>{};
    const me=game.match.byId(base.me);
    base={...base,tags:[],ranking:base.ranking.map(p=>p===me?{...me,grounded:true,air:0,slide:0,crouch:false,sprint:0,chute:false,sky:false,gun:0}:p),weapon:{...base.weapon,mag:24,size:30,reserve:90,reloading:0},
      hp:100,maxHp:100,shield:0,overclock:0,streak:4,banked:[1,0,0],frags:2,score:[61,54],time:432,ride:null,seat:-1,near:null,supply:null,knife:false};
    window.view=base;
  };
  window.thaw=()=>{ if(update) { game.hud.update=update; update=null; } freeze(false); };
  const spread=(v,change)=>{ for(const k in change) v[k]=k==="weapon"?{...base.weapon,...change.weapon}:k==="self"?v[k]:change[k]; if(change.self) v.ranking=v.ranking.map(p=>p.id===v.me?{...p,...change.self}:p); return v; };
  /** Long enough for every eased bar to arrive. */
  window.show=async(change={},settle=true)=>{ const v=spread({...base},change); for(let i=0;i<(settle?60:1);i++) update(v,settle?.1:1/60); game.input.sample(0,{vehicle:v.ride,seat:v.seat}); window.now=v; if(settle) await paint(); };
  window.tick=(v=window.now,dt=1/60)=>update(v,dt);
  window.craft=(name,change)=>{ const v=game.match.vehicles.find(v=>v.hp && (name==="air"?v.air:!v.air && v.style===name)); return v && {...v,hp:v.maxHp,speed:0,boost:false,seats:[base.me,null,null,null],...change}; };
  window.styles=(s,part)=>{ const c=getComputedStyle(one(s),part); return {color:c.color,content:c.content,animation:c.animationName,opacity:+c.opacity,bg:c.backgroundImage,border:c.borderImageSource,clip:c.clipPath,numeric:c.fontVariantNumeric,size:parseFloat(c.fontSize)}; };
  window.seen=n=>{ if(!n || !n.checkVisibility({opacityProperty:true,visibilityProperty:true})) return false; const b=box(n); return b.width>1 && b.height>1; };
  window.words=s=>one(s).textContent.replace(/\s+/g," ").trim();
  window.gauge=s=>{ const m=new DOMMatrix(getComputedStyle(one(s)).transform); return +m.a.toFixed(3); };
  const label=n=>n.matches('.medal')?'medal '+n.textContent.trim():n.dataset.action||n.id||String(n.className.baseVal??n.className).split(" ").slice(0,2).join(".")||n.tagName;
  /** Everything that could be wrong with a picture of the fight: something off the screen, over something else, or cut. */
  window.audit=()=>{
    const out=[], parts=all(".bz.hud :is(.sweep,.mate,.match>*,.ring-strip,.net,.frag,.vitals,.arsenal,.buff,.corner button,.medal,.multi,.telemetry,.staging,.storm,.radio,.bz-buy,.bz-strip,.bz-comms>*,.aim i,.prompt>*),.bz-touch button,.hudtop button").filter(seen);
    const at=b=>[b.left,b.top,b.right,b.bottom].map(Math.round).join(",");
    for(const [i,n] of parts.entries()) {
      const a=box(n);
      if(a.left<-.5 || a.top<-.5 || a.right>innerWidth+.5 || a.bottom>innerHeight+.5) out.push("off screen "+label(n)+" "+at(a));
      for(const m of parts.slice(i+1)) {
        if(n.contains(m) || m.contains(n)) continue;
        const b=box(m);
        if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1) out.push(label(n)+" "+at(a)+" meets "+label(m)+" "+at(b));
      }
    }
    // What belongs to a plate stays on it.
    for(const plate of [".vitals",".arsenal",".telemetry"]) { const p=one(plate); if(!seen(p)) continue; const a=box(p);
      for(const n of p.querySelectorAll(":not(.buff,svg *)")) if(seen(n)) { const b=box(n); if(b.left<a.left-2 || b.right>a.right+2 || b.top<a.top-2 || b.bottom>a.bottom+2) out.push(label(n)+" "+at(b)+" leaves "+plate+" "+at(a)); } }
    for(const n of all(".bz.hud :is(.hp,.hp b,.pose,.pose em,.equipped>span,.ammo,.belt>span,.match>div,.match small,.match p,.match p span,.telemetry header,.telemetry strong,.telemetry p,.telemetry .rail,.ring-strip,.buff,.bz-buy)"))
      if(seen(n) && raw_clientWidth(n) && raw_scrollWidth(n)>raw_clientWidth(n)+1) out.push("cut "+label(n)+" '"+n.textContent.trim().slice(0,30)+"' "+raw_scrollWidth(n)+">"+raw_clientWidth(n));
    for(const n of [document.documentElement,document.body,document.querySelector(".stage"),game.hud.el]) if(raw_scrollWidth(n)>raw_clientWidth(n)) out.push("sideways scroll "+label(n));
    return out;
  };
  /** The voice dock as a squad of three fills it, the longest it gets. */
  window.voices=on=>{
    const dock=one(".bz-comms"), state=dock.querySelector(".bz-mic-state"); dock.hidden=!on;
    dock.querySelector(".bz-speakers").innerHTML=on?["You","Bento-Kestrel","Bento-Warden"].map(name=>'<div class="bz-talker"><span class="bz-wave"><span></span><span></span><span></span></span><b>'+name+'</b></div>').join(""):"";
    state.textContent="HOLD MIC · PTT"; state.dataset.mic="ptt"; dock.querySelector("meter").hidden=!on; return paint();
  };
  /** What a run of updates asks of the page: bounds and size reads, records of any kind, and elements made or dropped. */
  window.churn=async(count,change)=>{
    const records=[], watch=new MutationObserver(list=>records.push(...list)); watch.observe(game.hud.el,{subtree:true,childList:true,attributes:true,characterData:true});
    const from=reads;
    for(let i=0;i<count;i++) { change?.(now,i); tick(); await frame(); }
    records.push(...watch.takeRecords()); watch.disconnect();
    const made=records.filter(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1));
    return {reads:reads-from,records:records.length,elements:made.length};
  };
}

const EMERALD="rgb(61, 240, 170)", AMBER="rgb(255, 184, 74)", CRIMSON="rgb(255, 69, 96)", TEAL="rgb(79, 233, 218)", CORAL="rgb(255, 111, 92)";
const proofs=["hud-combat-core-desktop-1920","hud-vehicle-telemetry-1920","hud-combat-mobile-landscape-844"];

test("SwiftShader built /blockzero.html: every state of the combat HUD",{skip,timeout:300000},async t=>{
  const errors=[], {run,open,deploy,layouts,calm}=await browser(t,errors);
  await open(1280,720); await deploy("tdm");

  await t.test("vitality: emerald, amber at 60, crimson at 30, and the alarm keeps still for whoever asks",async()=>{
    for(const [hp,tone,low] of [[100,EMERALD,false],[61,EMERALD,false],[60,AMBER,false],[31,AMBER,false],[30,CRIMSON,true],[1,CRIMSON,true]]) {
      await run(`show({hp:${hp}})`);
      assert.deepEqual(await run('[words(".hp b"),words(".hp small"),styles(".vitals").color,one(".vitals").classList.contains("low")]'),[String(hp),"HP",tone,low]);
      assert.equal(await run('gauge(".life i")'),hp/100,"the bar at "+hp);
      assert.equal(await run('styles(".vitals","::after").animation'),low?"bz-low":"none");
    }
    const plate=await run('styles(".vitals","::before")'), calmPlate=await run('show().then(()=>styles(".vitals","::before"))');
    assert.ok(plate.border.includes("gradient") && plate.clip.startsWith("polygon") && plate.bg.split("gradient").length>=6,"a cut plate with a steel rim, a sheen and depth");
    assert.notEqual(plate.border,calmPlate.border,"the rim turns with the alarm"); assert.equal(await run('styles(".hp b").numeric'),"tabular-nums");
    await run("show({hp:20,still:true})"); assert.equal(await run('styles(".vitals","::after").animation'),"none","the game's own setting");
    await calm(true); await run("show({hp:20})"); assert.equal(await run('styles(".vitals","::after").animation'),"none","the system's setting");
    assert.deepEqual(await run('document.getAnimations().filter(a=>a.effect.target?.closest?.(".vitals,.arsenal,.match,.telemetry") && a.effect.getComputedTiming().duration>1).map(a=>a.animationName)'),[]); await calm(false);
  });

  await t.test("stance and shield: one sign and one word, and a cyan rail while the shield holds",async()=>{
    const art=new Set();
    for(const [self,word] of [["{}","STAND"],["{sprint:1}","SPRINT"],["{crouch:true}","CROUCH"],["{slide:.5}","SLIDE"],["{grounded:false,air:1}","AIRBORNE"]]) {
      await run(`show({self:${self}})`); assert.equal(await run('words(".pose em")'),word); art.add(await run('one(".pose path").getAttribute("d")'));
    }
    assert.equal(art.size,5); assert.equal(await run('seen(one(".ward"))'),false);
    await run("show({shield:4},false)"); await run("show({shield:3})");
    assert.deepEqual(await run('[seen(one(".ward")),gauge(".ward i"),words(".buff"),styles(".ward i").color!==""]'),[true,.75,"Protected 3s",true]);
    await run("show({shield:2,overclock:6})"); assert.equal(await run('words(".buff")'),"Shield + Overclock 6s");
    await run("show({overclock:6})"); assert.deepEqual(await run('[words(".buff"),seen(one(".ward")),one(".buff").classList.contains("shielded")]'),["Overclock 6s",false,false]);
  });

  await t.test("the dock: white, amber in the last quarter, crimson when empty or reloading; what is spent steps back",async()=>{
    for(const [gun,state,tone] of [["{mag:30}","","rgb(255, 255, 255)"],["{mag:8}","","rgb(255, 255, 255)"],["{mag:7}","LOW",AMBER],["{mag:1}","LOW",AMBER],["{mag:0}","EMPTY",CRIMSON],["{mag:0,reloading:.4}","RELOAD",CRIMSON]]) {
      await run(`show({weapon:${gun}})`);
      assert.deepEqual(await run('[one(".ammo").dataset.state,styles(".ammo b").color,styles(".rounds").color,styles(".ammo","::after").content]'),[state,tone,tone,'"'+state+'"'],gun);
    }
    await run("show({weapon:{mag:7,reserve:42}})");
    const [mag,reserve]=await run('[styles(".ammo b").size,styles(".ammo span").size]'); assert.ok(mag>reserve*1.7,"the magazine leads the reserve "+[mag,reserve]);
    assert.deepEqual(await run('[words(".ammo b"),words(".ammo span"),one(".equipped>span").dataset.slot,seen(one(".equipped svg"))]'),["7","42","1",true]);
    await run("show({self:{gun:1}})"); assert.equal(await run('one(".equipped>span").dataset.slot'),"2");
    await run("show({knife:true})"); assert.deepEqual(await run('[words(".equipped>span"),one(".equipped>span").dataset.slot,one(".equipped [data-id=melee]")?.hidden??false,styles(".ammo").opacity<.5]'),["Katana","3",false,true]);
    const tiles=()=>run('[...one(".belt").children].map(n=>[n.classList.contains("ready"),n.classList.contains("spent"),+getComputedStyle(n).opacity])');
    await run("show({online:true})"); const full=await tiles();
    assert.deepEqual(full.map(n=>n.slice(0,2)),[[true,false],...Array(5).fill([false,false])]);
    await run("show({frags:0,online:false})"); const bare=await tiles();
    assert.ok(bare[3][1] && bare[3][2]<.6 && full[3][2]===1,"no grenades left"); assert.ok(bare[4][1] && bare[4][2]<.6,"no ability in a local match");
    assert.deepEqual(await run('[...one(".belt").querySelectorAll("kbd")].map(n=>n.textContent)'),["5","6","7","G","X","E","Z"]);
    assert.equal(await run('new Set([...one(".arsenal").querySelectorAll("kbd")].filter(seen).map(n=>Math.round(box(n).height))).size'),1,"one size of key");
  });

  await t.test("score: a wing for each side, the clock between them, the mode and its goal, and the objective below",async()=>{
    await run("show()");
    assert.deepEqual(await run('[words(".match b"),words(".match strong"),words(".match b:last-child"),words(".match small"),seen(one(".match p"))]'),["61","7:12","54","TDM · First to 75",false]);
    assert.deepEqual(await run('[...one(".match").querySelectorAll("b")].map(n=>[n.dataset.side,getComputedStyle(n).color,n.classList.contains("lead")])'),[["ALPHA",TEAL,true],["BRAVO",CORAL,false]]);
    assert.ok(await run('(()=>{const [a,b]=one(".match").querySelectorAll("b"),c=box(one(".match strong")),l=box(a),r=box(b);return Math.abs(l.width-r.width)<1 && Math.abs(l.right-c.left)<2 && Math.abs(c.right-r.left)<2 && Math.abs((c.left+c.right)/2-innerWidth/2)<1.5;})()'),"balanced about the clock");
    await run("show({team:1,score:[61,54]})"); assert.deepEqual(await run('[...one(".match").querySelectorAll("b")].map(n=>n.dataset.side+n.textContent)'),["BRAVO54","ALPHA61"]);
    for(const [mode,goal,label] of [["hardpoint",200,/^hardpoint · first to 200$/i],["domination",150,/^domination · first to 150$/i],["ffa",30,/^ffa · first to 30$/i]]) {
      await run(`show({mode:"${mode}",ffa:${mode==="ffa"},goal:${goal}})`); assert.match(await run('words(".match small")'),label);
    }
    assert.deepEqual(await run('[...one(".match").querySelectorAll("b")].map(n=>n.dataset.side)'),["YOU","RIVAL"]);
    const zone=(more,left=30)=>run(`show({mode:"hardpoint",goal:200,zone:{name:"SYNTH-CHEM STACKS",left:${left},owner:-1,contested:false,visible:false,x:0,y:0,distance:20,...${more}}})`);
    const bars=new Set();
    for(const [more,word,tone,cls] of [["{}","Capture",AMBER,"open"],["{owner:0}","Defend",TEAL,""],["{owner:1}","Attack",CORAL,""],["{owner:1,contested:true}","Contested",AMBER,"contested"]]) {
      await zone(more);
      assert.deepEqual(await run('[words(".match p span"),words(".match p em"),styles(".match p").color,[..."open contested".split(" ")].filter(c=>one(".match p").classList.contains(c)).join()]'),[word+" · SYNTH-CHEM STACKS","30s",tone,cls]);
      assert.ok(Math.abs(await run('gauge(".match p u")')-30/45)<.01); bars.add(await run('styles(".match p i").bg'));
    }
    assert.equal(bars.size,2,"a fight over the zone is striped");
    await zone("{owner:0}",9); assert.ok(Math.abs(await run('gauge(".match p u")')-.2)<.01);
    assert.ok(await run('box(one(".match p")).top>=box(one(".match small")).bottom-1'),"right below the mode");
  });

  await t.test("vehicle glass: name, speed, boost, hull, seats; height, climb and chute for the Hind",async()=>{
    const glass=()=>run(`({name:words(".telemetry strong"),speed:words(".telemetry .speed b"),rail:words(".telemetry .power"),hot:one(".telemetry .power").classList.contains("hot"),hull:gauge(".telemetry .hull u"),hp:one(".telemetry .hull").lastElementChild.textContent,
      critical:one(".telemetry").classList.contains("critical"),alert:seen(one(".telemetry header em"))?words(".telemetry header em"):"",alt:seen(one(".telemetry .height"))?words(".telemetry .height b"):null,
      seats:[...one(".telemetry header").querySelectorAll("b")].filter(seen).map(n=>n.textContent+(n.classList.contains("mine")?"*":n.classList.contains("taken")?"+":"")).join(" ")})`);
    const names=new Set();
    for(const style of await run('[...new Set(game.match.vehicles.filter(v=>!v.air).map(v=>v.style))]')) {
      await run(`show({ride:craft("${style}",{speed:29,boost:true,seats:[view.me,3,null,null]}),seat:0})`);
      const g=await glass(); names.add(g.name);
      assert.equal(g.speed,"104"); assert.ok(g.hot && /^NITRO ?ON$/.test(g.rail),g.rail); assert.equal(g.hull,1); assert.equal(g.alt,null); assert.match(g.seats,/^1\* 2\+( 3 4)?$/);
      await run(`show({ride:craft("${style}",{speed:12,hp:80}),seat:0})`); const hurt=await glass();
      assert.deepEqual([hurt.speed,hurt.hot,hurt.hp,hurt.critical,hurt.alert],["43",false,"80",true,"HULL CRITICAL · EXIT"]);
      assert.equal(await run('one(".telemetry .hull i").getBoundingClientRect().width>=48'),true);
    }
    for(const name of ["TERZO MILLENNIO","QUADRA V-TECH","KUSANAGI GT"]) assert.ok([...names].some(n=>n.toUpperCase()===name),name+" in "+[...names]);
    await run('show({ride:craft("air",{speed:20,y:60,lift:4}),seat:0,above:48,climb:4})'); const high=await glass();
    assert.deepEqual([high.name.toUpperCase(),high.speed,high.rail,high.alt,high.alert],["MI-24 HIND","72","CLIMB+4 M/S","48","GRAV-CHUTE READY"]);
    await run('show({ride:craft("air",{speed:8,hp:60}),seat:0,above:3,climb:-2})'); const low=await glass();
    assert.deepEqual([low.rail,low.alt,low.alert],["CLIMB-2 M/S","3","HULL CRITICAL · LAND"]);
    await run('show({ride:craft("",{seats:[3,view.me,null,null],speed:10}),seat:1})'); assert.match((await glass()).seats,/^1\+ 2\* 3 4$/);
    assert.ok(await run('seen(one(".arsenal"))'),"a passenger keeps the gun");
  });

  await t.test("120 quiet updates leave the page alone, and 120 of a fight never read it or build a node",async()=>{
    const quiet={reads:0,records:0,elements:0};
    for(const [name,state] of [["on foot","{hp:82}"],["the alarm","{hp:20,weapon:{mag:4}}"],["at the wheel",'{ride:craft("",{speed:24,boost:true}),seat:0}'],["in the Hind",'{ride:craft("air",{speed:20}),seat:0,above:40,climb:2}'],
      ["on the point",'{mode:"hardpoint",goal:200,zone:{name:"SYNTH-CHEM STACKS",left:30,owner:1,contested:true,visible:false,x:0,y:0,distance:20}}']]) {
      await run(`show(${state})`); await run("paint()");
      const before=await layouts(), asked=await run("churn(120)"), after=await layouts();
      assert.deepEqual(asked,quiet,name); assert.equal(after-before,0,name+": layouts");
    }
    await run("show({hp:100})");
    const fight=await run('churn(120,(v,i)=>{ v.hp=100-i*.7; v.shield=Math.max(0,1-i/60); v.weapon.mag=30-i%31; v.weapon.reloading=i%31===30?.5:0; v.time-=1/60; v.score=[61+(i>>5),54]; v.frags=i%3; v.streak=i%8; })');
    assert.deepEqual([fight.reads,fight.elements],[0,0],"on foot"); assert.ok(fight.records>100,"and it did change");
    await run('show({ride:craft("",{speed:5}),seat:0})');
    const race=await run('churn(120,(v,i)=>{ v.ride.speed=5+i*.2; v.ride.boost=i%40>20; v.ride.hp=500-i*3; })');
    assert.deepEqual([race.reads,race.elements],[0,0],"at the wheel"); assert.ok(race.records>100);
    await run('show({mode:"hardpoint",goal:200,zone:{name:"SYNTH-CHEM STACKS",left:45,owner:-1,contested:false,visible:false,x:0,y:0,distance:20}})');
    const point=await run('churn(120,(v,i)=>{ v.zone.left=45-i/4; v.zone.owner=i%40<20?0:1; v.zone.contested=i%30>20; })');
    assert.deepEqual([point.reads,point.elements],[0,0],"on the point");
  });
  assert.deepEqual(errors,[]);
});

const ZONE='{name:"SYNTH-CHEM STACKS",left:45,owner:1,contested:true,visible:false,x:0,y:0,distance:20}';
const SCENES={
  "full health":"{}", "low on both":"{hp:24,weapon:{mag:5},frags:0}", "empty behind a shield":"{hp:52,shield:3,weapon:{mag:0,reserve:120}}", "shield and overclock":"{shield:3,overclock:9,weapon:{mag:0,reloading:.5}}",
  "hardpoint":`{mode:"hardpoint",goal:200,score:[188,173],zone:${ZONE}}`, "katana, sliding":"{knife:true,self:{slide:1}}",
  "Terzo":'{ride:craft("",{speed:78,boost:true,seats:[view.me,3,4,5]}),seat:0}', "Terzo, failing":'{ride:craft("",{speed:78,hp:60}),seat:0}', "Hind":'{ride:craft("air",{speed:40,seats:[view.me,3,4,5]}),seat:0,above:148,climb:-6}', "Hind, failing":'{ride:craft("air",{speed:40,hp:60}),seat:0,above:148,climb:6}',
  "Terzo, second seat":'{ride:craft("",{speed:78,seats:[3,view.me,4,5]}),seat:1}', "Hind, second seat":'{ride:craft("air",{speed:40,seats:[3,view.me,4,5]}),seat:1,above:148,climb:6}'
};
// Three pages at a time: each view has a browser of its own.
test("SwiftShader built /blockzero.html: nothing meets, is cut or spills at six sizes",{skip,timeout:480000,concurrency:3},async t=>{
  await Promise.all([[1920,1080],[1280,720],[390,844],[320,568],[844,390],[568,320]].map(([width,height])=>t.test(width+"×"+height,async t=>{
    const errors=[], {run,open,deploy}=await browser(t,errors); const faults={}; let count=0, tight=false;
    const look=async name=>{ const found=(await run("audit()")).filter(f=>!tight || !/medal/.test(f)); if(found.length) faults[name]=found; count++; };
    await open(width,height);
    for(const mode of ["tdm","resurgence"]) {
      await deploy(mode);
      // In a battle the badge keeps the place Wave 39C gave it, which the two smallest phones share with the squad or the ring.
      tight=mode==="resurgence" && Math.min(width,height)===320;
      assert.deepEqual(await run("[innerWidth,innerHeight]"),[width,height]);
      for(const [name,state] of Object.entries(SCENES)) {
        if(mode==="resurgence" && name==="hardpoint") continue;
        await run(`show(${state})`); await look(mode+" "+name);
      }
      // Somebody else's kills fill the feed; then a double kill of one's own hangs its banner right below the objective.
      const kill=(id,target)=>`game.hud.event({type:"kill",id:${id},target:${target},weapon:"bx14",zone:"upper",streak:1})`, land='tick(now,.02); for(const a of document.getAnimations()) if(a.effect.getComputedTiming().endTime<1e5) a.finish(); return paint();';
      for(const name of mode==="tdm"?["full health","hardpoint"]:["full health"]) {
        await run(`show({...(${SCENES[name]}),...(view.battle && {battle:{...view.battle,warmup:0}})}).then(()=>{ window.foe=game.match.list.find(p=>p.team!==now.team).id; window.pal=game.match.list.find(p=>p.id!==now.me && p.team===now.team).id; ${kill("pal","foe")}; ${kill("foe","pal")}; ${land} })`);
        assert.ok(await run('[...document.querySelectorAll(".frag")].some(seen)'),mode+": the feed"); await look(mode+" "+name+" with the feed");
        await run(`(()=>{ ${kill("now.me","foe")}; ${kill("now.me","foe")}; ${land} })()`);
        assert.ok(await run('seen(one(".multi"))'),"the chain"); await look(mode+" "+name+" with a chain");
        // A phone on its side and 320 high has no free column for three voices; the dock stays where the match tools put it.
        if(height>320) { await run("voices(true)"); assert.ok(await run('seen(one(".bz-speakers"))')); await look(mode+" "+name+" with a chain and three voices"); await run("voices(false)"); }
      }
      assert.equal(await run('seen(one(".match"))'),mode==="tdm"); assert.equal(await run('seen(one(".ring-strip"))'),mode!=="tdm");
    }
    assert.equal(await run(`(()=>{const gl=game.theatre.renderer.getContext(); return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL).includes("SwiftShader") && gl.getError()===0;})()`),true);
    assert.deepEqual(faults,{}); assert.deepEqual(errors,[]);
    t.diagnostic(count+" states · 0px overflow · nothing meets the aim, the radar, the feed or a button · no console, HTTP or WebGL errors");
  })));
});

test("the three proofs are taken from a live match",{skip:skip || !capture,timeout:300000,concurrency:3},async t=>{
  const fight=(m,p)=>{
    m.score=[61,54]; Object.assign(p,{hp:24,streak:4,banked:[1,0,0],frags:2}); Object.assign(p.guns[0],{mag:6,reserve:90}); p.gun=0; p.spawned-=12;
    const foes=m.list.filter(q=>q.team!==p.team), side=m.list.filter(q=>q!==p && q.team===p.team);
    for(const [a,b,weapon,head] of [[side[0],foes[1],"bx14",true],[foes[2],side[1],"bx14",false],[p,foes[3],"bx14",false]]) game.hud.event({type:"kill",id:a.id,target:b.id,weapon,zone:head?"head":"upper",head,streak:1});
    return ()=>{ p.hp=24; p.hurt=2; p.shield=0; p.guns[0].mag=6; };
  };
  const drive=(m,p)=>{
    const v=m.vehicles.find(v=>!v.air && v.style==="")??m.vehicles.find(v=>!v.air), mate=m.list.find(q=>q!==p && q.team===p.team);
    m.score=[61,54]; p.hp=100; v.seats=[p.id,mate.id,null,null]; v.team=p.team; v.hp=v.maxHp*.86; p.spawned-=12; p.ride=v; p.seat=0;
    return ()=>{ v.speed=Math.max(v.speed,31); p.hurt=9; };
  };
  await Promise.all([[proofs[0],1920,1080,"high",fight,false],[proofs[1],1920,1080,"high",drive,true],[proofs[2],844,390,"medium",fight,false]].map(([name,width,height,graphics,scene,riding])=>t.test(name,async t=>{
    const errors=[], {send,run,until,open,shoot}=await browser(t,errors);
    // The same dice every time, so that a proof shows the same corner of the map.
    await send("Page.addScriptToEvaluateOnNewDocument",{source:`{ let n=40; Math.random=()=>(n=n*16807%2147483647)/2147483647; }`});
    await open(width,height,graphics); await run('game.start({mode:"tdm",map:"neorebirth"})'); await until('game.state==="match" && !!game.hud && !game.hud.el.hidden');
    // A click takes the mouse, so nothing asks for it; the throttle and the boost are really held.
    if(width>1000) {
      for(const type of ["mousePressed","mouseReleased"]) await send("Input.dispatchMouseEvent",{type,x:960,y:540,button:"left",clickCount:1});
      await until("!!document.pointerLockElement");
    }
    if(riding) for(const [key,code,vk] of [["w","KeyW",87],["Shift","ShiftLeft",16]]) await send("Input.dispatchKeyEvent",{type:"keyDown",key,code,windowsVirtualKeyCode:vk});
    assert.deepEqual(await run(`(async()=>{
      const m=game.match, p=m.byId(0); for(const q of m.list) if(q.brain) q.brain.think=()=>({moveX:0,moveZ:0,yaw:q.yaw,pitch:0,buttons:0,slot:-1,streak:-1});
      const keep=(${scene})(m,p), end=performance.now()+2600; while(performance.now()<end) { keep(); await frame(); }
      await paint(); return [p.alive,!!p.ride];
    })()`),[true,riding]);
    await shoot(name); assert.deepEqual(errors,[]);
  })));
});

test("three WebP proofs ship at their native sizes",()=>{
  for(const name of proofs) {
    const file=readFileSync(new URL(name+".webp",gallery)), kind=file.toString("latin1",12,16);
    assert.equal(file.toString("latin1",8,12),"WEBP"); assert.ok(file.length>20000,name);
    assert.deepEqual(kind==="VP8 "?[file.readUInt16LE(26)&16383,file.readUInt16LE(28)&16383]:kind==="VP8X"?[file.readUIntLE(24,3)+1,file.readUIntLE(27,3)+1]:null,name===proofs[2]?[844,390]:[1920,1080],name);
  }
});
