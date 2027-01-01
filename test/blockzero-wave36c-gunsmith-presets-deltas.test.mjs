// Wave 36C — live Gunsmith comparisons and the existing five-slot profile.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { preview } from "vite";
import { compareStats } from "../src/games/blockzero/lobby.js";
import { defaultBuild, GUNS, tune } from "../src/games/blockzero/weapons.js";
import { pickSlot, saved } from "../src/games/blockzero/loadouts.js";
import { PROFILE_KEY, cloneSlot, createProfile, factoryFitted, fromRemote, resetAttachments, toRemote } from "../src/games/blockzero/profile.js";

const kit={
  name:"Raven", xp:50820, stats:{matches:15}, settings:{graphics:"high",motion:false,master:0},
  loadout:{primary:"bx14",secondary:"m9",camos:{bx14:"cyber_pulse",m9:"carbon"},
    builds:{bx14:{muzzle:"brake",underbarrel:"foregrip",magazine:"fast"},m9:{muzzle:"suppressor"},sunbird:{magazine:"extended"}}},
};

test("signed changes use the equipped fittings and invert time, recoil and spread",()=>{
  const gun=build=>tune("bx14",build);
  const before=gun(kit.loadout.builds.bx14), after=gun({magazine:"extended",underbarrel:"angled"});
  const changes=(a,b)=>compareStats(a,b).stats.filter(r=>r.delta).map(r=>[r.name,r.delta,r.tone]);
  assert.deepEqual(changes(before,after),[
    ["Magazine",11,"gain"],["Aim time",-40,"gain"],["Recoil",.19,"loss"],["Reload",.63,"loss"],
  ]);
  assert.deepEqual(changes(after,before),[
    ["Magazine",-11,"loss"],["Aim time",40,"loss"],["Recoil",-.19,"gain"],["Reload",-.63,"gain"],
  ]);
  assert.deepEqual(changes(gun(),gun({optic:"acog",underbarrel:"laser"})),[["Aim time",24,"loss"],["Hip spread",-.72,"gain"]]);
});

test("identical builds have no changes, and damage compares all three zones per shot",()=>{
  for (const id of GUNS) {
    const {stats,damage}=compareStats(tune(id),tune(id,defaultBuild(id)));
    assert.equal(stats.length,8);
    for (const r of [...stats,...damage]) {
      assert.ok(!r.delta && !r.tone && !r.width,id+" "+r.name);
      assert.ok(r.start>0 && r.start<=100);
    }
  }
  const bx=tune("bx14"), sun=tune("sunbird");
  assert.deepEqual(compareStats(bx,sun).damage.map(r=>[r.name,r.delta,r.tone]),[
    ["Head",25,"gain"],["Chest",6,"gain"],["Limbs",3,"gain"],
  ]);
  assert.deepEqual(compareStats(sun,bx).damage.map(r=>r.delta),[-25,-6,-3]);
  assert.equal(compareStats(bx,tune("breach12")).damage[0].delta,40*8-60);
  for (const [a,b] of [[bx,tune("gl40")],[tune("gl40"),bx]]) {
    const {stats,damage}=compareStats(a,b);
    assert.equal(stats[1].delta,0);
    for (const row of [...stats,...damage]) assert.ok(row.start+row.width<=100.0001);
  }
});

test("clone skips edited presets, wraps, and requires the exact destination before replacing a custom kit",()=>{
  const data=fromRemote(null,kit);
  data.presets[1].name="Saved Rush";
  data.presets[2].builds.longbow.magazine="fast";
  const original=structuredClone(data.presets);
  assert.ok(cloneSlot(data));
  assert.equal(data.slot,3);
  assert.deepEqual(data.presets.slice(0,3),original.slice(0,3));
  assert.equal(data.presets[3].name,original[3].name);
  assert.ok(saved(data));
  assert.notEqual(data.presets[0].builds.bx14,data.presets[3].builds.bx14);
  assert.ok(cloneSlot(data));
  assert.equal(data.slot,4);
  const full=structuredClone(data);
  assert.equal(cloneSlot(data),false);
  assert.equal(cloneSlot(data,2),false);
  assert.deepEqual(data,full);
  assert.equal(cloneSlot(data,0),true);
  assert.equal(data.slot,0);
});

test("reset changes just the viewed gun in the clone, preserving finishes, local saves and wire fields",t=>{
  let stored=JSON.stringify(kit);
  const storage={getItem:()=>stored,setItem:(_,v)=>{stored=v;}};
  const profile=createProfile({storage}), {data}=profile;
  t.after(()=>profile.dispose());
  const save=()=>profile.change({loadout:data.loadout,presets:data.presets,slot:data.slot});
  const original=structuredClone(data.presets[0]), wire=toRemote(data);
  assert.ok(cloneSlot(data)); save();
  assert.equal(data.slot,1);
  assert.deepEqual(JSON.parse(stored).presets[1].builds,original.builds);
  assert.equal(factoryFitted(data.loadout,"bx14"),false);
  assert.equal(resetAttachments(data.loadout,"bx14"),true); save();
  assert.equal(resetAttachments(data.loadout,"bx14"),false);
  assert.equal(factoryFitted(data.loadout,"bx14"),true);
  assert.deepEqual(data.presets[0],original);
  assert.deepEqual(data.presets[1].builds,{...original.builds,bx14:defaultBuild("bx14")});
  assert.deepEqual(data.loadout.camos,kit.loadout.camos);
  const patch=toRemote(data);
  assert.deepEqual(Object.keys(patch),["displayName","operatorId","xp","rank","kills","deaths","wins","achievements","skins","builds","settings"]);
  assert.deepEqual(Object.keys(patch.settings),Object.keys(wire.settings));
  assert.deepEqual(patch.skins,wire.skins);
  assert.equal(patch.settings.loadoutSlot,1);
  assert.equal(patch.builds.length,6);
  for (const [i,build] of patch.builds.entries()) {
    assert.deepEqual(Object.keys(build),[...(i?["name"]:[]),"primary","secondary","attachments","secondaryAttachments"]);
    if (i) assert.equal(build.name,"F"+(i+1)+":"+data.presets[i-1].name);
  }
  const fresh=fromRemote(patch);
  assert.deepEqual(toRemote(fresh),patch);
  assert.deepEqual(fresh.presets,data.presets);
  pickSlot(fresh,0);
  assert.deepEqual(fresh.loadout.camos,kit.loadout.camos);
  assert.equal(resetAttachments(fresh.loadout,"m9"),true);
  assert.deepEqual(fresh.loadout.builds.bx14,original.builds.bx14);
  assert.deepEqual(fresh.loadout.builds.m9,defaultBuild("m9"));
});

// Run after npm run build. Only BZ_WAVE36C_CAPTURE=1 updates the three proofs.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
async function browser(t) {
  const server=await preview({preview:{host:"127.0.0.1",port:0},logLevel:"error"});
  const dir=mkdtempSync(join(tmpdir(),"bz-36c-")), errors=[], pending=new Map();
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
    localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify(fromRemote(null,kit)))});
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
  await send("Emulation.setDeviceMetricsOverride",{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await send("Page.navigate",{url:server.resolvedUrls.local[0]+"blockzero.html"});
  for (let i=0;i<600;i++) {
    await delay(100);
    assert.deepEqual(errors,[]);
    if (await run('!!document.querySelector(".stage")?.blockzero?.lobby && !!document.querySelector(\'[data-do="page:loadout"]\')').catch(()=>false)) break;
  }
  await run(`
    window.one=s=>document.querySelector(s);
    window.control=id=>one('.lobby [data-do="'+id+'"]');
    window.game=one(".stage").blockzero;
    window.nextPaint=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))));
    window.readKit=()=>{
      const {slot,presets,loadout}=JSON.parse(localStorage.getItem("${PROFILE_KEY}"));
      return {slot,presets,loadout};
    };
    control("page:loadout").click();
    document.fonts.ready.then(nextPaint)`);
  assert.match(await run(`(()=>{
    const gl=game.theatre.renderer.getContext();
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  })()`),/SwiftShader/);
  return {send,run,errors};
}

// Inspect nested containers too, so a clipped label cannot hide behind overflow:hidden.
function inspect() {
  const rect=n=>n.getBoundingClientRect();
  const nodes=[document.documentElement,...document.querySelectorAll(".stage,.lobby,.lobby nav,.lobby main,.smith,.smith *")];
  const spill=nodes.filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth).map(n=>[n.className||n.tagName,n.scrollWidth-n.clientWidth]);
  const stats=one(".ballistics"), kit=one(".kit");
  const collisions=[];
  for (const parent of document.querySelectorAll(".smith,.build-tools,.slot-row,.ballistics,.damage,.parts,.gun-list")) {
    const boxes=[...parent.children].filter(n=>n.clientWidth).map(rect);
    for (const [i,a] of boxes.entries()) for (const b of boxes.slice(i+1))
      if (Math.min(a.right,b.right)>Math.max(a.left,b.left)+.1 && Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+.1)
        collisions.push(parent.className);
  }
  const deltas=Object.fromEntries([...stats.querySelectorAll(".delta")].map(badge=>{
    const cell=badge.closest("[data-stat]"), fill=cell.querySelector(".track i+i");
    const [red,green]=getComputedStyle(badge).color.match(/\d+/g).map(Number);
    return [cell.dataset.stat,[badge.textContent,fill?.className,badge.classList.contains(fill?.className) &&
      (fill.className==="gain"?green>red:red>green) && rect(fill).width>0 && rect(fill.previousElementSibling).width>0]];
  }));
  const active=one(".slot[aria-pressed=true] small");
  return {spill,collisions,deltas,compare:stats.dataset.compare??"",focus:document.activeElement?.dataset.do,
    summary:active.clientWidth>0 && active.textContent,segments:stats.querySelectorAll(".track i+i").length,
    inside:rect(stats).bottom<=innerHeight && rect(kit).bottom<=innerHeight && rect(kit).height>0 && rect(one(".model")).height>0,
    unchanged:window.before===JSON.stringify(readKit()) && window.turntable===one(".model") &&
      window.overlay===game.theatre.post.overlay && window.chip===control(window.chip.dataset.do),
    gl:game.theatre.renderer.getContext().getError()};
}

test("SwiftShader built /blockzero.html previews, clones and resets in desktop and both phone orientations",
  {skip:!chrome || !existsSync("dist/blockzero.html"),timeout:480000},async t=>{
    const {send,run,errors}=await browser(t);
    const click=id=>run(`control("${id}").click()`);
    const mouse=(x,y)=>send("Input.dispatchMouseEvent",{type:"mouseMoved",x,y});
    const capture=async name=>{
      if (process.env.BZ_WAVE36C_CAPTURE!=="1") return;
      const dir=new URL("../docs/performance/blockzero-wave36c/",import.meta.url);
      mkdirSync(dir,{recursive:true});
      const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
      writeFileSync(new URL(name+".webp",dir),Buffer.from(data,"base64"));
    };
    for (const [width,height] of [[1920,1080],[1280,720],[390,844],[320,568],[844,390],[568,320]]) {
      const where=width+"×"+height;
      await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<1000});
      await send("Emulation.setTouchEmulationEnabled",{enabled:width<1000});
      await run("nextPaint()");
      assert.deepEqual(await run("[innerWidth,innerHeight]"),[width,height]);
      for (const [pane,id] of [["guns","gun:sunbird"],["parts","part:magazine:extended"]]) {
        await click("pane:"+pane);
        await run(`control("pane:${pane}").focus({preventScroll:true});
          window.chip=control("${id}"); chip.scrollIntoView({block:"nearest"}); nextPaint()`);
        const {x,y}=await run(`(()=>{
          window.before=JSON.stringify(readKit()); window.turntable=one(".model"); window.overlay=game.theatre.post.overlay;
          const b=chip.getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2};
        })()`);
        async function check(compare,focus) {
          const v=await run("("+inspect+")()"), label=where+" "+pane+" "+focus;
          assert.deepEqual(errors,[],label);
          assert.deepEqual(v.spill,[],label);
          assert.deepEqual(v.collisions,[],label);
          assert.equal(v.gl,0);
          assert.ok(v.inside,label+" panels fit");
          assert.ok(v.unchanged,label+" same kit, chip and turntable");
          assert.equal(v.compare,compare,label);
          assert.equal(v.focus,focus,label);
          assert.equal(v.summary,"BX-14 · M9 Bento");
          assert.equal(v.segments,Object.keys(v.deltas).length,label+" one segment per badge");
          if (!compare) return assert.deepEqual(v.deltas,{});
          if (pane==="guns") {
            assert.deepEqual(v.deltas.Head,["+25","gain",true]);
            assert.deepEqual(v.deltas.Chest,["+6","gain",true]);
            assert.deepEqual(v.deltas.Limbs,["+3","gain",true]);
            assert.deepEqual(v.deltas.Magazine,["+11","gain",true],"alternate uses its saved magazine");
            assert.deepEqual(v.deltas["Aim time"],["+40 ms","loss",true]);
          } else {
            assert.deepEqual(v.deltas,{Magazine:["+11","gain",true],Reload:["+0.63 s","loss",true]});
          }
        }
        await mouse(x,y);
        await check(id,"pane:"+pane);
        if (width===1920) await capture(pane==="parts"?"gunsmith-deltas-desktop-1920":"gunsmith-compare-guns-1920");
        if (width===390 && pane==="guns") await capture("gunsmith-mobile-390");
        await mouse(1,1);
        await check("","pane:"+pane);
        await run("chip.focus()");
        await check(id,id);
        await run(`control("pane:${pane}").focus({preventScroll:true})`);
        await check("","pane:"+pane);
      }
      if (width===1920) {
        await run('control("part:underbarrel:foregrip").focus()');
        for (const type of ["keyDown","keyUp"]) await send("Input.dispatchKeyEvent",{type,key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
        assert.deepEqual(await run('[document.activeElement.dataset.do,one(\'[data-stat="Aim time"] .gain.delta\').textContent]'),["part:underbarrel:angled","-40 ms"]);
        await run("tapPad(15)");
        assert.deepEqual(await run('[game.lobby.device,document.activeElement.dataset.do,one(".ballistics").dataset.compare,JSON.stringify(readKit())===before]'),
          ["gamepad","part:underbarrel:laser","part:underbarrel:laser",true]);
        await mouse(3,3);
      }
      const original=await run("readKit()");
      assert.equal(original.slot,0);
      await click("slotClone");
      const copy=await run("readKit()");
      assert.equal(copy.slot,1);
      assert.equal(await run('one(".lobby [role=status]").textContent'),"Cloned to Slot 2");
      assert.equal(await run('getComputedStyle(one(".lobby [role=status]")).pointerEvents'),"none");
      assert.deepEqual(copy.presets[1],{...original.presets[0],name:"Rush"});
      assert.deepEqual(copy.loadout,original.loadout);
      assert.equal(await run('control("wear:1").getAttribute("aria-pressed")'),"true");
      assert.equal(await run('control("resetAttachments").disabled'),false);
      await click("resetAttachments");
      const reset=await run("readKit()");
      assert.equal(await run('one(".lobby [role=status]").textContent'),"Attachments reset");
      assert.equal(await run('control("resetAttachments").disabled'),true);
      assert.deepEqual(reset.presets[0],original.presets[0]);
      assert.deepEqual(reset.loadout,{...original.loadout,builds:{...original.loadout.builds,bx14:defaultBuild("bx14")}});
      assert.deepEqual(reset.presets[1].builds.bx14,defaultBuild("bx14"));
      await click("slotReset"); await click("slotReset"); await click("wear:0");
      assert.deepEqual(await run("readKit().presets"),original.presets);
      assert.deepEqual(errors,[],where);
      t.diagnostic(where+" · unchanged preview and focus · saved clone and reset · 0px overflow · no console or HTTP errors");
    }
    // All five presets now have custom fittings. The next click offers to
    // replace the first slot and commits nothing until explicitly confirmed.
    for (let i=0;i<4;i++) await click("slotClone");
    const full=await run("readKit()");
    assert.equal(full.slot,4);
    await click("slotClone");
    assert.equal(await run('control("slotClone").textContent'),"Replace Slot 1?");
    assert.deepEqual(await run("readKit()"),full);
    await click("slotClone");
    assert.equal(await run("readKit().slot"),0);
    assert.deepEqual(errors,[]);
  });
