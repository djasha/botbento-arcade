// Wave 33C — derived career records, cloud ownership and the hosted game.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createServer, preview } from "vite";
import { STATS, ACHIEVEMENTS, earned, careerSummary, weaponMastery, nextUnlocks } from "../src/games/blockzero/awards.js";
import { PROFILE_KEY, toRemote, fromRemote, owns } from "../src/games/blockzero/profile.js";

const active = {
  name:"Raven", xp:75120, look:3, loadout:{primary:"bx14", camos:{bx14:"carbon"}},
  stats:{kills:367, deaths:204, matches:32, wins:21, heads:72, best:13, ar:156, smg:78, sg:24, mk:39, side:31,
    melee:12, frags:17, air:12, far:18, hold:232, assists:52, revenge:19, orbital:10},
  settings:{graphics:"low", master:0},
};
const veteran = { name:"Ace", xp:500000, stats:Object.fromEntries(STATS.map(stat=>[stat,1000])) };

test("fresh and incomplete careers have finite rates, six recruit classes and real first goals",()=>{
  for (const profile of [{}, {stats:{}}, {stats:{deaths:-2, heads:Infinity, kills:NaN, ar:-5, hold:-1}}]) {
    const s=careerSummary(profile);
    for (const value of Object.values(s)) assert.equal(value,0);
    const classes=weaponMastery(profile.stats);
    assert.deepEqual(classes.map(m=>m.stat),["ar","smg","sg","mk","side","melee"]);
    assert.ok(classes.every(m=>m.tier==="Recruit" && m.nextTier==="Bronze" && m.target>0 && !m.kills && m.progress===0));
    const first=nextUnlocks(profile,4);
    assert.deepEqual(first.map(a=>a.id),["arrival","raise","together","signal"]);
    assert.ok(first.every(a=>a.progress===0 && a.remaining===a.goal && a.percent===0));
  }
  const partial=careerSummary({stats:{kills:5,wins:3,heads:7}});
  assert.deepEqual([partial.kd,partial.winRate,partial.headshotRate],[5,0,100]);
  assert.equal(careerSummary({stats:{wins:8,matches:2}}).winRate,100);
});

test("combat and tactical records stay local and mastery targets follow each class finish",()=>{
  const original=structuredClone(active), s=careerSummary(active);
  assert.equal(s.kd,367/204);
  assert.deepEqual([s.winRate,s.headshotRate],[65.6,19.6]);
  for (const k of STATS) assert.equal(s[k],active.stats[k]);
  const classes=weaponMastery(active.stats);
  assert.deepEqual(classes.map(m=>[m.tier,m.kills,m.target]),[
    ["Gold",156,200],["Silver",78,100],["Bronze",24,25],["Bronze",39,40],["Silver",31,40],["Bronze",12,15],
  ]);
  for (const m of classes) {
    assert.equal(m.progress,m.kills/m.target);
    const goal=ACHIEVEMENTS.find(a=>a.stat===m.stat).goal;
    for (const [kills,tier] of [[Math.ceil(goal/2),"Bronze"],[goal,"Silver"],[2*goal,"Gold"],[4*goal,"Obsidian"]]) {
      assert.equal(weaponMastery({[m.stat]:kills}).find(w=>w.stat===m.stat).tier,tier);
    }
  }
  assert.deepEqual(active,original);
});

test("nearest locked finishes sort by fraction, remaining count, then achievement order",()=>{
  const before=structuredClone(active), next=nextUnlocks(active);
  assert.deepEqual(next.map(a=>[a.camoId,a.percent,a.remaining]),[["night",97.5,1],["terrace",96,1],["tatreez",96,3]]);
  assert.deepEqual(next[0],{id:"patience",name:"Patience",note:"40 eliminations with marksman rifles",stat:"mk",
    camoId:"night",camoName:"Night embroidery",goal:40,current:39,progress:39/40,percent:97.5,remaining:1,xp:250});
  assert.deepEqual(nextUnlocks({stats:{ar:40,smg:40,hold:240}},2).map(a=>a.id),["rifle","breeze"]);
  assert.deepEqual(nextUnlocks(active,0),[]);
  assert.deepEqual(nextUnlocks(active,-1),[]);
  assert.deepEqual(active,before);
});

test("fully decorated careers have no chase left, even on a second device with only synced awards",()=>{
  assert.equal(earned(veteran.stats).length,19);
  assert.deepEqual(nextUnlocks(veteran),[]);
  assert.deepEqual(nextUnlocks({achievements:earned(veteran.stats)}),[]);
  assert.equal(careerSummary(veteran).winRate,100);
  for (const m of weaponMastery(veteran.stats)) {
    assert.equal(m.tier,"Obsidian"); assert.equal(m.nextTier,null);
    assert.equal(m.progress,1); assert.ok(m.kills>=m.target);
  }
});

test("the wire shape round-trips without derived fields or loss of local stats and cloud-only finishes",()=>{
  const local=fromRemote(null,{...active,achievements:["patience"]}), wire=toRemote(local);
  assert.deepEqual(Object.keys(wire),["displayName","operatorId","xp","rank","kills","deaths","wins","achievements","skins","builds","settings"]);
  assert.deepEqual([wire.kills,wire.deaths,wire.wins,wire.rank],[367,204,21,23]);
  assert.deepEqual(wire.skins,{0:"carbon"});
  const loaded=fromRemote(wire,local);
  assert.deepEqual(loaded.stats,active.stats);
  assert.deepEqual(toRemote(loaded),wire);
  for (const profile of [loaded,fromRemote(wire)]) {
    assert.ok(owns("night",profile));
    assert.ok(!nextUnlocks(profile,19).some(a=>a.camoId==="night"));
  }
  assert.equal(nextUnlocks(loaded,1)[0].camoId,"terrace");
});

// The real /blockzero.html route. Run with BZ_WAVE33C_DIST=1 after a production build,
// or run directly against the source with Vite. Only a capture run writes proofs.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const sizes=[[1920,1080,"desktop"],[1280,720],[390,844,"mobile"],[320,568,"compact"],[844,390],[568,320]];

async function browser(t) {
  const options={host:"127.0.0.1",port:0}, production=process.env.BZ_WAVE33C_DIST==="1";
  if (!production && !existsSync(".studio-dist/lantern.js")) await import("../scripts/lantern.mjs");
  const server=production ? await preview({preview:options,logLevel:"error"})
    : await createServer({server:{...options,hmr:false},logLevel:"error"});
  if (!production) await server.listen();

  const root=join(homedir(),".cache","botbento-scratch");
  mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,"bz-33c-")), errors=[], pending=new Map();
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
    localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify(active))});
    const pad={index:0,id:"DualSense Wireless Controller",connected:true,mapping:"standard",axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,"getGamepads",{value:()=>[pad]});
    window.tapTrigger=async i=>{
      for (const pressed of [true,false]) {
        pad.buttons[i]={pressed,value:+pressed};
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      }
    };`});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  let loaded=false;
  async function open(width,height) {
    const mobile=width<1000;
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile});
    await send("Emulation.setTouchEmulationEnabled",{enabled:mobile});
    // Rotate and resize a running game. Navigating away during the background
    // operator downloads would cancel GLTFLoader's outstanding texture decodes.
    if (!loaded) {
      await send("Page.navigate",{url:server.resolvedUrls.local[0]+"blockzero.html"});
      for (let i=0;i<600 && !loaded;i++) {
        await delay(100);
        loaded=await run(`!!document.querySelector(".stage")?.blockzero?.lobby && !!document.querySelector('.lobby[data-screen="home"] [data-do="page:career"]')`).catch(()=>false);
        assert.deepEqual(errors,[]);
      }
      assert.ok(loaded,"Block Zero did not open the lobby");
    }
    await run("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))");
    const {x,y}=await run(`(()=>{const r=document.querySelector('[data-do="page:career"]').getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    if (mobile) {
      await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    } else {
      for (const type of ["mousePressed","mouseReleased"]) await send("Input.dispatchMouseEvent",{type,x,y,button:"left",clickCount:1});
    }
    await run("document.fonts.ready.then(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))");
    await run(`Promise.all(document.getAnimations().filter(a=>a.animationName==="bz-mastery").map(a=>a.finished.catch(()=>{}))).then(()=>true)`);
    assert.equal(await run('document.querySelector(".lobby main").scrollTop'),0);
    // Night embroidery has gold stitches on navy. A cold start can briefly
    // paint its striped blue fallback while the real pattern is in flight.
    await run(`(async()=>{
      const canvas=document.querySelector('.chase [data-skin="night"]'), ctx=canvas.getContext("2d");
      for(let i=0;i<100;i++) {
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        for(let j=0;j<pixels.length;j+=4) if(pixels[j]>160 && pixels[j+1]>120 && pixels[j+2]<140) return;
        await new Promise(done=>setTimeout(done,100));
      }
      throw Error("Missing embroidered camo artwork");
    })()`);
  }
  return {run,open,send,errors};
}

// Runs in the game page. Check nested overflow as well as the viewport, even below the fold.
function inspectCareer() {
  const one=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
  const box=n=>n.getBoundingClientRect(), visible=n=>n.clientWidth && n.clientHeight;
  const lobby=one(".lobby"), main=one(".lobby main"), area=one(".career"), legend=one(".lobby .pad-legend");
  const spill=[document.documentElement,one(".stage"),lobby,main,area,...all(".lobby nav,.career *,.lobby .pad-legend")]
    .filter(n=>visible(n) && n.scrollWidth>n.clientWidth).map(n=>[n.className||n.tagName,n.scrollWidth-n.clientWidth]);
  const overlap=[];
  for (const parent of all(".career,.career-stats,.numbers,.highlights,.progression,.spotlight,.mastery,.career-line,.career .tabs,.career .finishes")) {
    const nodes=[...parent.children].filter(visible);
    nodes.forEach((n,i)=>{
      const a=box(n);
      for (const other of nodes.slice(i+1)) {
        const b=box(other);
        if (Math.min(a.right,b.right)>Math.max(a.left,b.left)+.1 && Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+.1)
          overlap.push(parent.className);
      }
    });
  }
  const unpainted=all(".career canvas").filter(n=>{
    if (!visible(n)) return true;
    const c=n.getContext("2d"), p=c.getImageData(0,n.height/2,n.width,1).data;
    return !p[3] || !p.some((v,i)=>v!==p[i%4]);
  }).map(n=>n.dataset.skin);
  const gl=one(".stage").blockzero.theatre.renderer.getContext();
  const stats=Object.fromEntries(all(".career dt").map(dt=>[dt.textContent,dt.nextElementSibling.textContent]));
  return {
    size:[innerWidth,innerHeight], dashboard:area.clientWidth, overflow:spill, overlap, unpainted,
    driver:gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL), gl:gl.getError(),
    hero:one(".crest").textContent.replace(/\s+/g," "), emblem:!!one(".crest svg"), stats,
    unlocks:all(".chase").map(n=>[n.querySelector("canvas").dataset.skin,n.querySelector("strong").textContent,
      n.querySelector(".track").getAttribute("aria-valuenow"),n.querySelector("b").textContent,n.querySelector("em").textContent]),
    bars:all(".mastery .gain").map(n=>[n.closest("[data-class]").dataset.class,parseFloat(n.style.width)]),
    columns:new Set(all(".mastery>div").map(n=>box(n).left)).size,
    filter:one(".career .tabs [aria-pressed=true]").dataset.do,
    cards:all(".career .finishes>div").length, complete:all(".career .finishes .complete").length,
    legend:visible(legend) && box(legend).top>=box(main).bottom ? legend.textContent.replace(/\s+/g," ") : "",
    invalid:/NaN|Infinity|undefined/.test(area.innerHTML),
  };
}

test("SwiftShader /blockzero.html career, spotlight swatches, mastery, filters and controller at desktop and phone sizes",
  {skip:!chrome,timeout:300000},async t=>{
    const {open,run,send,errors}=await browser(t);
    async function check(where,filter,total,owned) {
      const view=await run("("+inspectCareer+")()");
      for (const field of ["overflow","overlap","unpainted"]) assert.deepEqual(view[field],[],where+" "+field);
      assert.equal(view.gl,0,where);
      assert.equal(view.invalid,false,where);
      assert.deepEqual([view.filter,view.cards,view.complete],["awards:"+filter,total,owned],where);
      assert.deepEqual(errors,[],where);
      return view;
    }
    for (const [width,height,proof] of sizes) {
      const where=width+"×"+height;
      await open(width,height);
      const v=await check(where,"all",19,8);
      assert.deepEqual(v.size,[width,height]);
      assert.match(v.driver,/SwiftShader/);
      assert.ok(v.emblem);
      for (const text of ["Rank 23 · 75120 XP","Raven","1930 XP to rank 24","8 / 19 Finishes"]) assert.ok(v.hero.includes(text),where+" "+v.hero);
      assert.deepEqual(v.stats,{"K/D":"1.80","Win Rate":"65.6%","Headshot %":"19.6%",Kills:"367",Wins:"21","Best Streak":"13",
        Matches:"32",Deaths:"204",Assists:"52",Headshots:"72",Longshots:"18",Melee:"12",Airborne:"12",Frags:"17",Orbital:"10","Objective Hold":"232 s"});
      assert.deepEqual(v.unlocks,[["night","Night embroidery","97.5","1 left","+250 XP"],
        ["terrace","Terraces","96","1 left","+250 XP"],["tatreez","Tatreez","96","3 left","+250 XP"]]);
      assert.equal(v.columns,width<1000?1:2);
      assert.deepEqual(v.bars,[["ar",78],["smg",78],["sg",96],["mk",97.5],["side",77.5],["melee",80]]);
      if (proof && process.env.BZ_WAVE33C_CAPTURE==="1") {
        const dir=new URL("../docs/performance/blockzero-wave33c/",import.meta.url);
        mkdirSync(dir,{recursive:true});
        const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
        writeFileSync(new URL("career-"+proof+"-"+width+".webp",dir),Buffer.from(data,"base64"));
      }
      for (const [filter,total,owned] of [["unlocked",8,8],["in progress",11,0],["all",19,8]]) {
        await run(`document.querySelector('[data-do="awards:${filter}"]').click()`);
        await check(where,filter,total,owned);
      }
      await run("tapTrigger(7)");
      const pad=await check(where,"unlocked",8,8);
      assert.match(pad.legend,/L2 R2 Filter/);
      await run("tapTrigger(6)");
      await check(where,"all",19,8);
      t.diagnostic(where+" · "+v.dashboard+"px inside panel · 0px horizontal overflow · "+v.columns+" mastery columns · no browser errors");
    }
    // A signed-in veteran and a new player also exercise the empty filters.
    const load=profile=>run(`document.querySelector(".stage").blockzero.lobby.update({user:{handle:"ace"},sync:"Synced",profile:${JSON.stringify(fromRemote(null,profile))}})`);
    await load(veteran);
    const max=await check("veteran","all",19,19);
    assert.match(max.hero,/Maximum rank/);
    assert.equal(max.unlocks.length,0);
    assert.equal(await run('document.querySelector(".spotlight p").textContent'),"All 19 mastery finishes unlocked");
    assert.equal(await run('document.querySelector(".lobby .linked").textContent'),"@aceSynced");
    await run("tapTrigger(6)");
    await check("veteran","in progress",0,0);
    await load({});
    await run("tapTrigger(6)");
    const fresh=await check("recruit","unlocked",0,0);
    assert.equal(fresh.stats["Win Rate"],"0%");
    assert.equal(fresh.stats["K/D"],"0.00");
  });
