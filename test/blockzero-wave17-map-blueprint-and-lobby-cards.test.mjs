import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, createServer } from "vite";
import { drawMapBlueprint, mapMeta } from "../src/games/blockzero/map-blueprint.js";
import { arenas, mapNames, playerCap, resurgenceMaps } from "../src/games/blockzero/maps/catalog.js";
import { testsiteCollision, extraMaps } from "../src/games/blockzero/maps/extra-maps.js";
import { pads } from "../src/games/blockzero/vehicles.js";
import { MAT } from "../src/games/blockzero/collision.js";

const scratch=join(homedir(),".cache","botbento-scratch");
const cpu=["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
  "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox"];
const env={...process.env,TMPDIR:scratch,LIBGL_ALWAYS_SOFTWARE:"1"};

test("all arena details use manifest dimensions, playlist caps and real vehicle availability",()=>{
  assert.equal(arenas.length,12);
  assert.equal(mapMeta("unknown"),null);
  const tiers=new Set(), themes=new Set();
  for (const id of arenas) {
    const m=mapMeta(id), layout=id==="testsite"?testsiteCollision:extraMaps[id];
    assert.deepEqual([m.width,m.depth],layout.size,id);
    assert.equal(m.vehicles,!!pads[id],id);
    assert.equal(m.resurgence,resurgenceMaps.includes(id),id);
    assert.equal(m.night,!!layout.night,id);
    assert.equal(m.sizeTier==="Large" || m.sizeTier==="Mega",m.resurgence,id);
    assert.ok(m.theme && m.note,id);
    assert.equal(m.maxPlayers,playerCap(id,m.resurgence?"resurgence":"tdm"));
    for (const mode of ["tdm","ffa","hardpoint","domination","br","resurgence"])
      assert.equal(mapMeta(id,mode).maxPlayers,playerCap(id,mode),id+" "+mode);
    themes.add(m.theme); tiers.add(m.sizeTier);
  }
  assert.deepEqual(tiers,new Set(["Compact","Medium","Large","Mega"]));
  assert.equal(themes.size,12);
  assert.equal(Object.keys(pads).length,6);
});

test("overhead layers have finite coordinates at both scales and preserve shared collider order",t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,"devicePixelRatio");
  Object.defineProperty(globalThis,"devicePixelRatio",{value:2,configurable:true});
  t.after(()=>old?Object.defineProperty(globalThis,"devicePixelRatio",old):delete globalThis.devicePixelRatio);
  for(const id of arenas) {
    const map=id==="testsite"?testsiteCollision:extraMaps[id], before=map.colliders.slice();
    for (const [clientWidth,clientHeight] of [[840,500],[97,55]]) {
      const calls=[], ctx=new Proxy({},{
        get:(o,key)=>o[key]??((...args)=>{
          for(const v of args) if(typeof v!=="string") assert.ok(Number.isFinite(v),id+" "+String(key));
          calls.push([key,...args]);return ctx;
        }),
      });
      const canvas={clientWidth,clientHeight,getContext:kind=>{assert.equal(kind,"2d");return ctx;}};
      drawMapBlueprint(canvas,id);
      assert.deepEqual([canvas.width,canvas.height],[2*clientWidth,2*clientHeight]);
      const count=name=>calls.filter(c=>c[0]===name).length;
      assert.equal(count("save"),count("restore"));
      assert.equal(count("arc"),pads[id]?.length??0,id);
      assert.equal(calls.filter(c=>c[0]==="strokeRect" && c[1]===-6 && c[3]===12).length,map.hardpoints.length);
      assert.ok(count("fillRect")>map.hardpoints.length*2+20,id);
      if(clientWidth>500) {
        const angles=calls.filter(c=>c[0]==="rotate").map(c=>c[1]);
        for(const c of before.filter(c=>c[1]+c[4]>.02 && c[8]!==MAT.clip && c[3]*c[5]>1))
          assert.ok(angles.includes(-c[6]),id+" footprint yaw");
        assert.ok(calls.some(([key,text])=>key==="fillText" && text==="A"),id);
      }
    }
    assert.deepEqual(map.colliders,before);
  }
  assert.doesNotThrow(()=>drawMapBlueprint({getContext:()=>null},"depot"));
});

// Bundle the real lobby into a file: page. Drive Wave 16B's actual gamepad poll
// with a frame clock so a held key, or a modal that leaks focus, fails reliably.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
test("offline selectors, keyboard and pad focus, cancellation, match updates and guest locks",{skip:!chrome},async()=>{
  const entry=`
    import {createLobby} from "/src/games/blockzero/lobby.js";
    import {maps} from "/src/games/blockzero/maps/registry.js";
    import {createProfile} from "/src/games/blockzero/profile.js";
    const pad={id:"Xbox",index:0,connected:true,buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,"getGamepads",{value:()=>[pad]});
    let tick,now=0,started,plan;
    window.requestAnimationFrame=cb=>{tick=cb;return 1;};
    const frame=()=>tick(now+=17),tap=i=>{pad.buttons[i].pressed=true;frame();pad.buttons[i].pressed=false;frame();};
    const profile=createProfile({storage:{getItem:()=>null,setItem(){}}});
    const catalog=maps();
    const lobby=createLobby(document.body,{profile:profile.data,maps:catalog,looks:[],on:{
      preview(){},change(){},party:p=>plan=p?.plan,play:p=>started=p,online:p=>started=p
    }});
    const $=q=>lobby.el.querySelector(q), all=q=>[...lobby.el.querySelectorAll(q)];
    const button=id=>$('[data-do="'+id+'"]'),click=id=>button(id).click(),focus=id=>document.activeElement===button(id);
    const key=(key,repeat=false)=>document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key,repeat,bubbles:true,cancelable:true}));
    const check=(ok,description)=>{if(!ok)throw Error(description+" / "+document.activeElement?.dataset.do)};
    const preview=()=>$(".intel canvas").dataset.blueprint;
    lobby.open();frame();
    check($(".arena canvas") && $(".arena").textContent.includes("66×36 m · 24P"),"arena details");
    check($(".playlist .insignia") && $(".playlist").textContent.includes("6v6 · First to 75 kills"),"mode details");
    click("cycle:map");check($(".arena canvas").dataset.blueprint==="depot","next map");
    click("previous:map");click("select:map");
    check(maps().length===12 && all(".arena-tile").length===12 && all(".arena-tile canvas").length===12 && focus("pick:testsite"),"offline maps");
    check(${JSON.stringify(arenas)}.every(id=>button("pick:"+id)?.querySelector("canvas")),"every map preview");
    // An embedded game can change activeElement before its window receives focusin.
    const delayFocus=e=>e.stopPropagation();
    lobby.el.addEventListener("focusin",delayFocus,true);
    key("ArrowRight");check(preview()==="depot" && $(".intel-head h2").textContent==="Bento Depot","arrow preview");
    button("pick:citadelruins").dispatchEvent(new PointerEvent("pointerover",{pointerType:"mouse",bubbles:true}));
    check(preview()==="citadelruins" && $(".intel-copy").textContent.includes("Limestone Fortress"),"hover preview");
    lobby.el.removeEventListener("focusin",delayFocus,true);
    check($(".arena canvas").dataset.blueprint==="testsite","preview does not select");
    const focusBefore=document.activeElement, nav=$("nav"), hero=$(".champion");
    for(const m of catalog) {
      m.preview="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
      lobby.previewReady(m);
    }
    check(document.activeElement===focusBefore&&nav===$("nav")&&hero===$(".champion"),"images keep focus and the menu intact");
    check($(".arena img")?.dataset.arena==="testsite" && $(".intel-head img")?.dataset.arena==="citadelruins","selected and hovered images");
    check(all(".arena-tile img").length===catalog.length && $(".arena canvas") && $(".intel canvas"),"only fallback images are replaced");
    key("Escape");key("Escape",true);
    check(!$(".selector") && lobby.screen==="home" && focus("select:map"),"single back");
    tap(0);tap(15);check(preview()==="depot","A and D-pad");
    tap(2);tap(3);tap(5);check(!started && $(".map-selector") && !$(".rule-dialog"),"no background shortcuts");
    check(getComputedStyle($(".selector .pad-legend")).display==="flex" && all(".selector [data-pad-key]").length===2,"scoped legend");
    tap(1);check(focus("select:map") && !$(".selector"),"B returns focus");
    tap(0);pad.axes[1]=1;frame();pad.axes[1]=0;frame();
    check(preview()==="spiredistrict","left stick");tap(0);click("play");
    check(started.map==="spiredistrict" && started.mode==="tdm","pad confirm");
    click("select:mode");check(all(".mode-tile").length===6 && focus("pick:tdm"),"mode dialog");
    tap(15);tap(1);check(focus("select:mode") && !$(".selector"),"B cancels mode");
    tap(0);tap(15);tap(0);click("play");
    check(started.mode==="resurgence" && started.map==="neorebirth" && started.rules.squadSize===4,"auto-compatible map");
    click("cycle:map");click("play");check(started.map==="froststation","compatible cycling");
    click("select:map");check(all(".arena-tile.switches").length===6,"marked small maps");
    click("pick:depot");click("play");check(started.mode==="tdm" && started.map==="depot","announced TDM switch");
    click("select:mode");key("Tab");check($(".selector").contains(document.activeElement),"tab stays inside");
    const shade=$(".selector-shade");shade.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));shade.click();
    check(!$(".selector") && focus("select:mode"),"backdrop");
    click("select:mode");click("pick:domination");
    check(button("online") && plan.mode==="domination","directory-only mode");
    click("select:map");button("pick:skydeck").focus();check(plan.map==="depot","party has no speculative map");
    lobby.update({party:{host:false,members:[{name:"Ben",look:0,id:2,host:true}],plan:{map:"citadelruins",mode:"br",squadSize:3,difficulty:"expert"}}});
    check(!$(".selector") && $(".arena").textContent.includes("Olive Citadel") && $(".playlist").textContent.includes("Battle Royale"),"host takeover");
    for(const id of ["select:map","select:mode","cycle:map","previous:map","cycle:mode","previous:mode","cycle:difficulty","cycle:squadSize","rules"]) {
      check(button(id).disabled,id+" locked");click(id);
    }
    click("online");check(!$(".selector") && started.map==="citadelruins" && started.mode==="br" && started.rules.squadSize===3,"guest plan");
    lobby.dispose();profile.dispose();
  `;
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"selector-test",resolveId:id=>id.endsWith("selector-test")?"\0selector-test":null,load:id=>id==="\0selector-test"?entry:null}],
    build:{write:false,lib:{entry:"selector-test",formats:["iife"],name:"SelectorTest"}}});
  mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-select-"));
  try {
    const file=join(dir,"lobby.html");
    writeFileSync(file,`<!doctype html><body><script>try{${chunk.code}
      document.body.textContent="PASS";}catch(e){document.body.textContent=e.stack}</script>`);
    const html=execFileSync(chrome,["--headless",...cpu,"--disable-background-networking","--window-size=1440,900",
      "--user-data-dir="+dir,"--dump-dom",pathToFileURL(file).href],{env,timeout:45000,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:8e6});
    assert.match(html.slice(-1200),/<body>PASS<\/body>/);
  } finally {rmSync(dir,{recursive:true,force:true,maxRetries:3});}
});

// Set BZ_WAVE17_PLAYWRIGHT to Playwright's index.mjs. BZ_WAVE17_CAPTURE=1
// refreshes the seven WebPs directly from the full game in SwiftShader.
const playwright=process.env.BZ_WAVE17_PLAYWRIGHT;
test("live lobby and selectors fit desktop and touch with clean WebGL, console and HTTP",{skip:!playwright,timeout:480000},async t=>{
  const {chromium}=await import(playwright);
  const server=await createServer({logLevel:"error",server:{host:"127.0.0.1",port:0,hmr:false}});
  await server.listen();t.after(()=>server.close());
  mkdirSync(scratch,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.BZ_WAVE17_CHROME,env,args:cpu});
  t.after(()=>browser.close());
  const dir=new URL("../docs/performance/blockzero-wave17/",import.meta.url);
  for (const [width,height] of [[390,844],[1440,900],[1920,1080]]) {
    const mobile=width===390, errors=[];
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    page.setDefaultTimeout(90000);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{
      if (m.type()==="error" || /GL_INVALID|WebGL: (?:INVALID|OUT_OF_MEMORY|CONTEXT_LOST)/i.test(m.text())) errors.push(m.text());
    });
    page.on("response",r=>{if(r.status()>=400) errors.push(r.status()+" "+r.url());});
    await page.addInitScript(()=>localStorage.setItem("blockzero.profile.v1",JSON.stringify({
      look:3,xp:6500,settings:{graphics:"medium",motion:false,master:0},
    })));
    await page.goto(server.resolvedUrls.local[0]+"?game=blockzero",{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>document.querySelector(".stage")?.blockzero?.theatre?.post?.overlay && document.querySelector(".arena img"));
    const driver=await page.evaluate(()=>{
      const gl=document.querySelector(".stage").blockzero.theatre.renderer.getContext();
      return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    });
    assert.match(driver,/SwiftShader/);
    const cdp=await page.context().newCDPSession(page);
    const control=id=>page.locator('[data-do="'+id+'"]');
    const press=id=>mobile?control(id).tap():control(id).click();
    async function check(name) {
      const result=await page.evaluate(async()=>{
        await document.fonts.ready;
        await Promise.all([...document.querySelectorAll(".lobby img")].map(i=>i.decode()));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const nodes=[document.documentElement,...document.querySelectorAll(".stage,.lobby,.lobby main,.home,.setup,.feature,.feature-main,.feature-text,.selector,.selection,.arena-tile,.mode-tile,.intel")];
        const overflow=nodes.filter(n=>n.scrollWidth>n.clientWidth).map(n=>[n.className,n.scrollWidth-n.clientWidth]);
        const scroll=[...document.querySelectorAll(".lobby main,.setup,.selector,.selection,.arena-tile,.mode-tile")].filter(n=>n.scrollHeight>n.clientHeight+1).map(n=>n.className);
        const canvas=document.querySelector(".intel canvas")??document.querySelector(".arena canvas");
        const ctx=canvas.getContext("2d");
        const ink=canvas.clientWidth>0 && ctx.getImageData(canvas.width/2,canvas.height/2,1,1).data[3]===255;
        return {overflow,scroll,ink,gl:document.querySelector(".stage").blockzero.theatre.renderer.getContext().getError()};
      });
      assert.deepEqual(result,{overflow:[],scroll:[],ink:true,gl:0},width+" "+name);
      if(name && process.env.BZ_WAVE17_CAPTURE==="1" && width!==1440) {
        mkdirSync(dir,{recursive:true});
        const {data}=await cdp.send("Page.captureScreenshot",{format:"webp",quality:94});
        writeFileSync(new URL(name+".webp",dir),Buffer.from(data,"base64"));
      }
    }
    await press("select:mode");await press("pick:resurgence");
    await check(mobile?"lobby-home-cards-390":"lobby-home-cards");
    await press("select:map");
    assert.equal(await page.locator(".arena-tile").count(),arenas.length);
    assert.equal(await page.locator(".intel-head h2").textContent(),mapNames.neorebirth);
    await check(mobile?"map-selector-390":"map-selector-neorebirth");
    if (!mobile) {
      await control("pick:citadelruins").hover();
      assert.equal(await page.locator(".intel canvas").getAttribute("data-blueprint"),"citadelruins");
      await check("map-selector-citadelruins");
      await page.keyboard.press("Enter");
      assert.equal(await page.locator(".arena canvas").getAttribute("data-blueprint"),"citadelruins");
      await page.mouse.move(1,1);
    } else await press("cancel");
    await press("select:mode");
    assert.equal(await page.locator(".mode-tile").count(),6);
    await check(mobile?"mode-selector-390":"mode-selector-cards");
    await page.keyboard.press("Escape");
    await press("queue:online");
    await check();
    if (mobile) {
      await page.setViewportSize({width:320,height:568});
      const fit=await control("online").evaluate(cta=>{
        const rect=cta.getBoundingClientRect(), setup=cta.closest(".setup");
        const clipped=[...setup.querySelectorAll("button,input")].filter(n=>
          n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1);
        // On short phones the arena photo replaces the blueprint.
        const photo=setup.querySelector(".arena img");
        return {photoOnly:setup.querySelector(".arena canvas").clientWidth===0 && photo.clientWidth>0 && photo.naturalWidth>0,
          visible:rect.height>=42 && rect.bottom<=Math.min(innerHeight,setup.closest(".home").getBoundingClientRect().bottom+1),
          clipped:clipped.map(n=>n.dataset.do||n.dataset.field)};
      });
      assert.deepEqual(fit,{photoOnly:true,visible:true,clipped:[]},"Quick Play and squad settings fit a short phone");
    }
    assert.deepEqual(errors,[]);
    t.diagnostic(width+"×"+height+" · SwiftShader · zero overflow or browser errors");
    await cdp.detach();await page.close();
  }
});
