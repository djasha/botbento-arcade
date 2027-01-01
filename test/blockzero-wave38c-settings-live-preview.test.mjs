// Wave 38C — one-tap quality profiles, a live graphics summary and a live HUD preview.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { preview } from "vite";
import { createLobby, hudPreview, matchProfile, quickProfiles, visualSummary } from "../src/games/blockzero/lobby.js";
import { bloomLevels, resolveAA } from "../src/games/blockzero/post.js";
import { PROFILE_KEY, cleanSettings, fromRemote, toRemote } from "../src/games/blockzero/profile.js";
import { defaultLoadout } from "../src/games/blockzero/weapons.js";

const tuned=["graphics","scale","aa","shadows","bloom"];
const wanted={
  smooth:{graphics:"medium",scale:.85,aa:"auto",shadows:true,bloom:true},
  balanced:{graphics:"auto",scale:1,aa:"auto",shadows:true,bloom:true},
  high:{graphics:"high",scale:1,aa:"smaa",shadows:true,bloom:true},
  ultra:{graphics:"ultra",scale:1,aa:"smaa",shadows:true,bloom:true},
};
const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o[k]]));

test("each quick profile is a saved, synced combination and any edit to it reads as Custom",()=>{
  assert.deepEqual(Object.keys(quickProfiles),Object.keys(wanted));
  assert.deepEqual(Object.values(quickProfiles).map(p=>p.label),["Smooth (Max FPS)","Balanced (Auto)","High Visuals","Ultra Showcase"]);
  assert.equal(matchProfile(cleanSettings()),"balanced","a fresh profile");
  assert.equal(matchProfile({}),"balanced","nothing saved yet");
  for (const [id,set] of Object.entries(wanted)) {
    assert.deepEqual(quickProfiles[id].set,set);
    const settings=Object.assign(cleanSettings(),set);
    // Neither the local sanitiser nor the cloud wire rounds a value away.
    assert.deepEqual(pick(cleanSettings(settings),tuned),set,id);
    assert.deepEqual(pick(fromRemote(toRemote({name:"Raven",settings})).settings,tuned),set,id+" synced");
    assert.equal(matchProfile(settings),id);
    for (const edit of [{scale:.7},{shadows:false},{bloom:false},{aa:"off"},{graphics:"low"}])
      assert.equal(matchProfile({...settings,...edit}),"custom",id+" "+JSON.stringify(edit));
    assert.equal(matchProfile({...settings,fov:110,sharpness:.9,screenSize:"wide"}),id,"personal choices stay out of it");
  }
  assert.equal(matchProfile({...cleanSettings(),aa:true}),"balanced","an old anti-aliasing switch");
  assert.equal(matchProfile({...cleanSettings(),scale:.5+7*.05,graphics:"medium"}),"smooth","a slider's rounding");
});

test("the summary resolves anti-aliasing and bloom the way the renderer does",()=>{
  for (const graphics of ["auto","low","medium","high","ultra"])
    for (const aa of ["auto","smaa","msaa","off",true,false])
      for (const bloom of [true,false]) {
        const s={graphics,aa,bloom,shadows:true,scale:.65,fov:103}, v=visualSummary(s), high=graphics!=="low";
        assert.equal(v.aa,resolveAA(s,high),graphics+" "+aa);
        assert.equal(v.bloom,bloomLevels(s,high)>0,graphics+" bloom "+bloom);
        assert.deepEqual([v.fov,v.scale],[103,65]);
      }
  assert.deepEqual(visualSummary({}),{fov:90,scale:100,auto:true,aa:"msaa",shadows:true,bloom:true});
});

test("the HUD preview follows crosshair, damage numbers, overlay and reduced motion",()=>{
  const count=(html,re)=>(html.match(re)??[]).length;
  for (const crosshair of ["white","mint","gold","off"]) for (const numbers of [true,false]) for (const overlay of [true,false]) for (const motion of [true,false]) {
    const html=hudPreview({crosshair,numbers,overlay,motion});
    assert.match(html,new RegExp('data-crosshair="'+crosshair+'"'));
    assert.match(html,/Daylight[\s\S]*Neon night/);
    assert.equal(count(html,/class="reticle"/g),crosshair==="off"?0:2,"one over each backdrop");
    assert.equal(count(html,/Crosshair off/g),crosshair==="off"?1:0);
    assert.equal(count(html,/<em>28<\/em>/g),numbers?2:0);
    assert.equal(html.includes("120 FPS · 28 MS"),overlay);
    for (const [flag,on] of [["numbers",numbers],["overlay",overlay],["motion",!motion]])
      assert.match(html,new RegExp('data-flag="'+flag+'" class="'+(on?"on":"off")+'">[^<]+<b>'+(on?"On":"Off")+"</b>"),flag);
  }
  assert.match(hudPreview({crosshair:"<img>"}),/data-crosshair="white"/);
});

test("the lobby applies a profile in one press, marks edits as Custom and redraws the preview",t=>{
  const strip={innerHTML:""}, state={textContent:""};
  const buttons=Object.keys(wanted).map(id=>({dataset:{do:"preset:"+id},pressed:"",setAttribute(_,v){this.pressed=v;}}));
  const quick={dataset:{},querySelector:()=>state,querySelectorAll:()=>buttons};
  const el=Object.assign(new EventTarget(),{dataset:{},classList:{toggle(){}},replaceChildren(){},remove(){},innerHTML:"",
    querySelector(q) {
      if (q==="[role=status]") return {};
      if (!this.innerHTML.includes('class="visual-summary"')) return null;
      return q===".visual-summary"?strip:q===".quick-profile"?quick:null;
    },
    querySelectorAll:()=>[]});
  const doc={querySelector:()=>true,createElement:()=>el};
  for (const [name,value] of Object.entries({document:doc,window:new EventTarget(),ResizeObserver:class{disconnect(){}},
    requestAnimationFrame:()=>1,cancelAnimationFrame(){}})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    globalThis[name]=value;
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name];});
  }
  const profile={name:"Player",settings:cleanSettings({fov:104,sharpness:.8}),xp:0,loadout:defaultLoadout()};
  let changes=0;
  const lobby=createLobby({ownerDocument:doc,append(){}},{profile,maps:[{id:"testsite",name:"Test Site"}],on:{change:()=>changes++}});
  const click=action=>el.onclick({target:{closest:s=>s==="button"?{dataset:{do:action}}:null}});
  const pressed=()=>[...el.innerHTML.matchAll(/data-do="preset:(\w+)"[^>]*aria-pressed="true"/g)].map(m=>m[1]);
  lobby.open("settings");
  assert.deepEqual(pressed(),["balanced"]);
  // The strip leads the page, the summary stands right above the sliders, and nothing was dropped.
  const order=['class="quick-profile"','data-do="fullscreen"','data-do="cycle:screenSize"','data-do="reset:all"','class="visual-summary"',
    'data-do="cycle:graphics"','data-do="cycle:aa"','data-range="sharpness"','data-range="scale"','data-do="toggle:shadows"','data-do="toggle:bloom"','data-range="fov"'];
  const at=order.map(s=>el.innerHTML.indexOf(s));
  assert.ok(at.every(i=>i>0),String(at));
  assert.deepEqual(at,[...at].sort((a,b)=>a-b));
  for (const id of ["smooth","high","ultra","balanced"]) {
    const before=changes;
    click("preset:"+id);
    assert.equal(changes,before+1,"saved once");
    assert.deepEqual(pick(profile.settings,tuned),wanted[id]);
    assert.deepEqual([profile.settings.fov,profile.settings.sharpness],[104,.8]);
    assert.deepEqual(pressed(),[id]);
    assert.ok(el.innerHTML.includes('data-profile="'+id+'"'));
    assert.ok(el.innerHTML.includes("Effective scale <b>"+(id==="smooth"?85:100)+"%</b>"));
    assert.match(el.innerHTML,/FOV <b>104°<\/b>/);
  }
  const drag=(key,value)=>{
    const output={};
    el.oninput({target:{dataset:{range:key},valueAsNumber:value,nextElementSibling:output}});
    return output.textContent;
  };
  const page=el.innerHTML;
  assert.equal(drag("fov",111),"111");
  assert.match(strip.innerHTML,/FOV <b>111°<\/b>/);
  assert.equal(state.textContent,"Balanced (Auto)");
  assert.equal(drag("scale",.7),"70%");
  assert.match(strip.innerHTML,/Effective scale <b>70%<\/b>/);
  assert.equal(state.textContent,"Custom");
  assert.equal(quick.dataset.profile,"custom");
  assert.deepEqual(buttons.map(b=>b.pressed),["false","false","false","false"]);
  assert.equal(drag("scale",.85),"85%");
  assert.equal(state.textContent,"Custom","Balanced is not at 85%");
  assert.equal(el.innerHTML,page,"a dragged slider is never rebuilt");
  click("toggle:bloom");
  assert.match(el.innerHTML,/data-fx="bloom" class="off">Bloom Off/);
  assert.match(el.innerHTML,/data-profile="custom"[\s\S]*?>Custom<\/b>/);
  click("reset:all"); click("reset:all");
  assert.deepEqual(pressed(),["balanced"]);

  click("group:Gameplay & HUD");
  const inOrder=['class="hud-preview"','data-do="cycle:crosshair"','data-do="toggle:motion"','class="bz-rules"','data-do="reset:all"'].map(s=>el.innerHTML.indexOf(s));
  assert.ok(inOrder.every(i=>i>0),String(inOrder));
  assert.deepEqual(inOrder,[...inOrder].sort((a,b)=>a-b));
  for (const crosshair of ["mint","gold","off","white"]) {
    click("cycle:crosshair");
    assert.equal(profile.settings.crosshair,crosshair);
    assert.match(el.innerHTML,new RegExp('data-crosshair="'+crosshair+'"'));
  }
  click("toggle:numbers"); assert.doesNotMatch(el.innerHTML,/<em>28<\/em>/); assert.match(el.innerHTML,/data-flag="numbers" class="off"/);
  click("toggle:overlay"); assert.match(el.innerHTML,/120 FPS · 28 MS/);
  click("toggle:motion"); assert.equal(profile.settings.motion,false); assert.match(el.innerHTML,/data-flag="motion" class="on">Reduced motion <b>On/);
  lobby.dispose();
});

// Run after npm run build. Only BZ_WAVE38C_CAPTURE=1 updates the three proofs.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const skip=!chrome || !existsSync("dist/blockzero.html");
async function browser(t,settings) {
  const server=await preview({preview:{host:"127.0.0.1",port:0},logLevel:"error"});
  const dir=mkdtempSync(join(tmpdir(),"bz-38c-")), errors=[], pending=new Map();
  const child=spawn(chrome,["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking",
    "--disable-extensions","--mute-audio","--remote-debugging-pipe","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","ignore","pipe","pipe"],env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  // DevTools pipe messages are NUL-delimited. No open debugging port or browser dependency.
  let buffer="", sequence=0, sessionId;
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence;
    pending.set(id,{resolve,reject});
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+"\0");
  });
  child.stdio[4].setEncoding("utf8").on("data",chunk=>{
    const messages=(buffer+chunk).split("\0");
    buffer=messages.pop();
    for (const message of messages) {
      const {id,method,params,result,error}=JSON.parse(message);
      if (method==="Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description??params.exceptionDetails.text);
      if (method==="Runtime.consoleAPICalled" && params.type==="error") errors.push(params.args.map(a=>a.value??a.description).join(" "));
      if (method==="Log.entryAdded" && params.entry.level==="error") errors.push(params.entry.text);
      if (method==="Network.responseReceived" && params.response.status>=400) errors.push(params.response.status+" "+params.response.url);
      const job=pending.get(id);
      if (job) { pending.delete(id); if (error) job.reject(Error(error.message)); else job.resolve(result); }
    }
  });
  const exited=new Promise(done=>child.once("exit",()=>{
    for (const job of pending.values()) job.reject(Error("Chrome exited"));
    done();
  }));
  t.after(async()=>{
    const timer=setTimeout(()=>child.kill(),5000);
    sessionId=undefined;
    if (child.exitCode===null) void send("Browser.close").catch(()=>{});
    await exited; clearTimeout(timer);
    await server.close();
    await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  });
  const page=(await send("Target.getTargets")).targetInfos.find(target=>target.type==="page");
  ({sessionId}=await send("Target.attachToTarget",{targetId:page.targetId,flatten:true}));
  for (const domain of ["Page","Network","Log","Runtime"]) await send(domain+".enable");
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`
    localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify(fromRemote(null,{name:"Raven",settings:{master:0,...settings}})))});
    const pad={index:0,id:"DualSense Wireless Controller",connected:true,mapping:"standard",axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,"getGamepads",{value:()=>[pad]});
    window.tapPad=async i=>{
      // One poll per edge. Two software-rendered frames can cross the repeat delay.
      for (const pressed of [true,false]) {
        pad.buttons[i]={pressed,value:+pressed};
        await new Promise(requestAnimationFrame);
      }
    };`});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  async function viewport(width,height) {
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<1000});
    await send("Emulation.setTouchEmulationEnabled",{enabled:width<1000});
  }
  await viewport(1280,720);
  await send("Page.navigate",{url:server.resolvedUrls.local[0]+"blockzero.html"});
  for (let i=0;i<600;i++) {
    await delay(100);
    assert.deepEqual(errors,[]);
    if (await run('!!document.querySelector(".stage")?.blockzero?.lobby && !!document.querySelector(\'[data-do="page:settings"]\')').catch(()=>false)) break;
  }
  await run(`
    window.one=s=>document.querySelector(s);
    window.control=id=>one('.lobby [data-do="'+id+'"]');
    window.game=one(".stage").blockzero;
    window.nextPaint=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))));
    window.saved=()=>JSON.parse(localStorage.getItem("${PROFILE_KEY}")).settings;
    document.fonts.ready.then(nextPaint)`);
  assert.match(await run(`(()=>{
    const gl=game.theatre.renderer.getContext();
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  })()`),/SwiftShader/);
  return {send,run,errors,viewport};
}

// Sideways spill anywhere in the page, and anything standing on anything else. The tab strips may scroll by design.
function inspect() {
  const box=n=>n.getBoundingClientRect(), shown=n=>box(n).width>0 && box(n).height>0;
  const nodes=[document.documentElement,document.body,...document.querySelectorAll(".stage,.lobby,.lobby nav,.lobby main,.preferences,.preferences *")]
    .filter(n=>!n.matches(".tabs"));
  const spill=nodes.filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth).map(n=>[n.className||n.tagName,n.scrollWidth-n.clientWidth]);
  const panel=box(one(".preferences")), outside=[], collisions=[];
  for (const n of document.querySelectorAll(".preferences *")) {
    if (!shown(n) || n.closest(".tabs")) continue;
    const r=box(n);
    if (r.left<panel.left-.5 || r.right>panel.right+.5 || r.left<-.5 || r.right>innerWidth+.5) outside.push(n.className||n.tagName);
  }
  for (const parent of document.querySelectorAll(".preferences,.quick-profile>div,.visual-summary,.visual-summary ul,.hud-preview ul,.hud-scene")) {
    const parts=parent.matches(".hud-scene")?[...parent.querySelectorAll("span,p,em,.reticle b")]:[...parent.children].filter(n=>!n.matches(".tabs"));
    const boxes=parts.filter(shown).map(n=>[n,box(n)]);
    for (const [i,[a,ra]] of boxes.entries()) for (const [b,rb] of boxes.slice(i+1))
      if (!(a.closest(".reticle") && a.parentElement===b.parentElement) &&
        Math.min(ra.right,rb.right)>Math.max(ra.left,rb.left)+.5 && Math.min(ra.bottom,rb.bottom)>Math.max(ra.top,rb.top)+.5)
        collisions.push(parent.className+": "+a.textContent.slice(0,20)+" / "+b.textContent.slice(0,20));
  }
  const cut=[...document.querySelectorAll(".quick-profile button *,.visual-summary li,.hud-preview li,.hud-scene span,.hud-scene p")]
    .filter(n=>n.scrollWidth>n.clientWidth+1 && n.clientWidth).map(n=>n.textContent);
  return {spill,outside,collisions,cut};
}
const clean={spill:[],outside:[],collisions:[],cut:[]};

// What the player sees: the saved values, the pressed profile and the read-outs beside the sliders.
function graphics() {
  const {graphics,scale,aa,shadows,bloom,fov}=saved();
  return {set:{graphics,scale,aa,shadows,bloom},fov,profile:one(".quick-profile p b").textContent,
    pressed:[...document.querySelectorAll('.quick-profile [aria-pressed="true"]')].map(b=>b.dataset.do),
    readout:[...document.querySelectorAll(".visual-summary .readout b,.visual-summary li")].map(n=>n.textContent),
    arc:one(".visual-summary path").getAttribute("d")};
}
function hud() {
  const halves=[...document.querySelectorAll(".hud-scene>div")], reticle=one(".hud-scene .reticle");
  return {halves:halves.map(n=>getComputedStyle(n).backgroundImage.startsWith("radial")?"night":"day"),
    reticles:document.querySelectorAll(".hud-scene .reticle").length,colour:reticle && getComputedStyle(reticle).color,
    off:one(".reticle-off")?.textContent??"",numbers:document.querySelectorAll(".hud-scene em").length,
    net:one(".net-sample")?.textContent??"",flags:[...document.querySelectorAll(".hud-preview li")].map(n=>n.textContent)};
}

test("SwiftShader built /blockzero.html: both settings tabs answer at once and fit desktop and phone",{skip,timeout:480000},async t=>{
  const {send,run,errors,viewport}=await browser(t,{graphics:"auto"});
  // A pressed button holds focus in the browser; click() alone would not give it.
  const click=id=>run(`control("${id}").focus({preventScroll:true}); control("${id}").click(); nextPaint()`);
  const key=async name=>{
    const code={ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40}[name];
    for (const type of ["keyDown","keyUp"]) await send("Input.dispatchKeyEvent",{type,key:name,code:name,windowsVirtualKeyCode:code});
  };
  const read=()=>run("("+graphics+")()"), seen=()=>run("("+hud+")()");
  const fits=async label=>{
    await run("nextPaint()");
    assert.deepEqual(await run("("+inspect+")()"),clean,label);
    assert.deepEqual(errors,[],label);
  };
  const capture=async name=>{
    if (process.env.BZ_WAVE38C_CAPTURE!=="1") return;
    const dir=new URL("../docs/performance/blockzero-wave38c/",import.meta.url);
    mkdirSync(dir,{recursive:true});
    await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:1,y:1});
    await run("document.activeElement?.blur(); one('.lobby main').scrollTo(0,0); nextPaint()");
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:92});
    writeFileSync(new URL(name+".webp",dir),Buffer.from(data,"base64"));
  };
  await run('control("page:settings").click(); nextPaint()');
  for (const [width,height] of [[1920,1080],[1280,720],[390,844],[320,568],[844,390],[568,320]]) {
    const where=width+"×"+height;
    await viewport(width,height);
    await click("group:Graphics");
    assert.deepEqual(await run("[innerWidth,innerHeight]"),[width,height]);
    await click("preset:balanced");
    let v=await read();
    assert.deepEqual(v.readout,["90°","100%","AA MSAA 4× · Auto","Shadows On","Bloom On"],where);
    await fits(where+" Balanced");
    for (const [id,set] of Object.entries(wanted)) {
      await click("preset:"+id);
      v=await read();
      assert.deepEqual(v.set,set,where+" "+id);
      assert.deepEqual(v.pressed,["preset:"+id]);
      assert.equal(v.profile,quickProfiles[id].label);
      assert.equal(v.readout[1],id==="smooth"?"85%":"100%");
      assert.equal(await run("document.activeElement.dataset.do"),"preset:"+id,"focus stays on the press");
      await fits(where+" "+id);
    }
    // Real arrow keys on a slider: the read-outs move, the slider is the same element and keeps focus.
    await run(`window.slider=one('[data-range="scale"]'); slider.focus(); true`);
    await key("ArrowLeft");
    v=await read();
    assert.deepEqual([v.set.scale,v.profile,v.pressed,v.readout[1]],[.95,"Custom",[],"95%"],where);
    assert.equal(await run('document.activeElement===slider && slider.isConnected && slider.nextElementSibling.textContent'),"95%");
    await fits(where+" Custom");
    await key("ArrowRight");
    assert.equal((await read()).profile,"Ultra Showcase","back on the profile");
    const arc=(await read()).arc;
    await run(`window.slider=one('[data-range="fov"]'); slider.focus(); true`);
    for (let i=0;i<5;i++) await key("ArrowRight");
    v=await read();
    assert.deepEqual([v.fov,v.readout[0],v.profile],[95,"95°","Ultra Showcase"],where+" a wider view is not Custom");
    assert.notEqual(v.arc,arc,"the arc opens with it");
    for (let i=0;i<5;i++) await key("ArrowLeft");
    await click("toggle:shadows");
    v=await read();
    assert.deepEqual([v.profile,v.readout[3]],["Custom","Shadows Off"]);
    await click("toggle:shadows");
    if (width===1920) { await click("preset:smooth"); await capture("settings-graphics-presets-1920"); }
    if (width===390) { await click("preset:smooth"); await fits(where+" proof"); await capture("settings-mobile-390"); }

    await click("group:Gameplay & HUD");
    let h=await seen();
    assert.deepEqual(h.halves,["day","night"],where);
    assert.deepEqual([h.reticles,h.colour,h.off,h.numbers,h.net],[2,"rgb(255, 255, 255)","",2,""],where);
    assert.deepEqual(h.flags,["Damage numbers On","FPS / ping Off","Reduced motion Off"]);
    await fits(where+" HUD");
    for (const [crosshair,colour] of [["mint","rgb(79, 233, 218)"],["gold","rgb(255, 184, 74)"],["off",null],["white","rgb(255, 255, 255)"]]) {
      await click("cycle:crosshair");
      h=await seen();
      assert.equal(await run("saved().crosshair"),crosshair);
      assert.deepEqual([h.reticles,h.colour,h.off],colour?[2,colour,""]:[0,null,"Crosshair off"],where+" "+crosshair);
      await fits(where+" crosshair "+crosshair);
    }
    await click("toggle:overlay"); await click("toggle:numbers"); await click("toggle:motion");
    h=await seen();
    assert.deepEqual([h.numbers,h.net],[0,"120 FPS · 28 MS"],where);
    assert.deepEqual(h.flags,["Damage numbers Off","FPS / ping On","Reduced motion On"]);
    await fits(where+" HUD switched");
    // The widest case: everything on and no crosshair.
    await click("toggle:numbers");
    for (let i=0;i<3;i++) await click("cycle:crosshair");
    assert.equal((await seen()).off,"Crosshair off");
    await fits(where+" HUD crowded");
    await click("cycle:crosshair");
    // The card is in sight together with the switch that changes it.
    if (height>=720) assert.ok(await run(`(()=>{one('.lobby main').scrollTo(0,0); control("cycle:crosshair").scrollIntoView({block:"nearest"});
      return one(".hud-scene").getBoundingClientRect().top>=one(".lobby main").getBoundingClientRect().top-1;})()`),where+" preview scrolled away");
    if (width===1920) {
      await click("cycle:crosshair"); await click("toggle:motion");
      await capture("settings-crosshair-preview-1920");
      await click("toggle:motion");
      for (let i=0;i<3;i++) await click("cycle:crosshair");
    }
    await click("toggle:overlay"); await click("toggle:motion");
    assert.deepEqual(errors,[],where);
    t.diagnostic(where+" · four profiles, Custom, live FOV and scale, four reticles · 0px overflow · no console or HTTP errors");
  }
  // A controller reaches every profile, presses it and walks on to the sliders. X still resets.
  await viewport(1280,720);
  await click("group:Graphics");
  await click("preset:balanced");
  await run('one(\'[data-do="group:Graphics"]\').focus(); tapPad(13)');
  const focused=()=>run("document.activeElement.dataset.do??document.activeElement.dataset.range");
  assert.equal(await focused(),"preset:smooth","down from the tab");
  for (const id of ["balanced","high","ultra"]) { await run("tapPad(15)"); assert.equal(await focused(),"preset:"+id); }
  await run("tapPad(0)");
  assert.deepEqual([(await read()).profile,await focused()],["Ultra Showcase","preset:ultra"]);
  const walked=new Set();
  for (let i=0;i<14;i++) { await run("tapPad(13)"); walked.add(await focused()); }
  for (const id of ["fullscreen","cycle:screenSize","reset:all","cycle:graphics","cycle:aa","sharpness","scale","toggle:shadows","toggle:bloom","fov"])
    assert.ok(walked.has(id),"the pad never reaches "+id+": "+[...walked]);
  await run("tapPad(2)"); await run("tapPad(2)");
  assert.equal((await read()).profile,"Balanced (Auto)","X reset everything");
  assert.deepEqual(errors,[]);
});

test("SwiftShader: profiles also reconfigure a lobby that is drawing its 3D stage",{skip,timeout:480000},async t=>{
  // An explicit preset skips the software cover, so the renderer behind the menu is live.
  const {run,errors,viewport}=await browser(t,{graphics:"medium",scale:.5});
  await viewport(640,360);
  for (let i=0;i<1200 && await run("!!game.theatre.post")!==true;i++) await delay(100);
  assert.equal(await run("!!game.theatre.post"),true);
  await run('control("page:settings").click(); nextPaint()');
  for (const id of ["ultra","smooth","high","balanced"]) {
    await run(`control("preset:${id}").click(); nextPaint()`);
    assert.deepEqual((await run("("+graphics+")()")).set,wanted[id],id);
    assert.equal(await run("game.theatre.renderer.getContext().getError()"),0,id);
    assert.deepEqual(errors,[],id);
  }
});
