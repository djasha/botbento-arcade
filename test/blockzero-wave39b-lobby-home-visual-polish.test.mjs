// Wave 39B — the Home dock, the arena selector and the mode selector: true facts, clear colours, nothing in the way.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { preview } from "vite";
import { createLobby } from "../src/games/blockzero/lobby.js";
import { mapMeta } from "../src/games/blockzero/map-blueprint.js";
import { arenas, mapNames, playerCap } from "../src/games/blockzero/maps/catalog.js";
import { PROFILE_KEY, cleanSettings, fromRemote } from "../src/games/blockzero/profile.js";
import { matchTerms } from "../src/games/blockzero/rules.js";
import { MODES } from "../src/games/blockzero/sim.js";
import { WEAPONS, defaultLoadout } from "../src/games/blockzero/weapons.js";

const modes=["tdm","resurgence","hardpoint","domination","ffa","br"], battles=["br","resurgence"];
const text=html=>html.replace(/<[^>]+>/g,"").replace(/\s+/g," ").trim();
const words=html=>[...html.matchAll(/<(?:b|span)[^>]*>([^<]+)</g)].map(m=>m[1]);

/** The menu in Node: its markup, and a press on any of its buttons. */
function menu(t) {
  let lobby;
  t.after(()=>lobby?.dispose());   // first, while its stand-in window is still there
  const el=Object.assign(new EventTarget(),{dataset:{},classList:{toggle(){}},replaceChildren(){},remove(){},innerHTML:"",
    querySelector:q=>q==="[role=status]"?{}:null,querySelectorAll:()=>[]});
  const doc={querySelector:()=>true,createElement:()=>el};
  for (const [name,value] of Object.entries({document:doc,window:new EventTarget(),ResizeObserver:class{observe(){} disconnect(){}},
    requestAnimationFrame:()=>1,cancelAnimationFrame(){}})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    globalThis[name]=value;
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name];});
  }
  const profile={name:"Player",look:0,settings:cleanSettings(),xp:0,loadout:defaultLoadout()};
  lobby=createLobby({ownerDocument:doc,append(){}},{profile,maps:arenas.map(id=>({id,name:mapNames[id]})),
    looks:[{id:0,name:"Vex"}],on:{change(){}}});
  const click=action=>el.onclick({target:{closest:s=>s==="button"?{dataset:{do:action}}:null}});
  const button=action=>el.innerHTML.match(new RegExp('<button type="button" data-do="'+action+'" class="([^"]*)"([^>]*)>([\\s\\S]*?)</button>'));
  lobby.open("home");
  return {lobby,profile,click,button,el,actions:()=>[...el.innerHTML.matchAll(/data-do="([^"]+)"/g)].map(m=>m[1])};
}

test("every arena fact on the Home card, its tile and the intel panel comes from the map itself",t=>{
  const {click,button}=menu(t);
  for (const id of arenas) {
    click("select:map");
    const [,,,tile]=button("pick:"+id), featured=mapMeta(id);
    assert.equal(tile.match(/class="tier">([^<]+)/)[1],featured.sizeTier,id);
    assert.deepEqual(words(tile.match(/class="tile-tags">([\s\S]*)<\/span>/)[1]),
      [featured.maxPlayers+"P",...featured.vehicles?["Vehicles"]:[],...featured.resurgence?["Resurgence"]:[]],id);
    click("pick:"+id);
    for (const mode of ["tdm","br"]) {
      click("select:mode"); click("pick:"+mode);
      const m=mapMeta(id,mode), card=button("select:map")[3];
      // It reads and copies as one line, whatever the sheet makes of it.
      assert.equal(text(card.match(/class="feature-meta">([\s\S]*)<\/span><\/span>/)[1]),
        [m.sizeTier,m.width+"×"+m.depth+" m",m.maxPlayers+"P",...m.vehicles?["Vehicles"]:[],m.theme].join(" · "),id+" "+mode);
      assert.match(card,/Arena <em>Change ›<\/em>/);
    }
  }
});

test("modes carry their family, player cap and the goal the match will really use",t=>{
  const {click,button,el}=menu(t);
  const goal=id=>battles.includes(id)?"Last squad wins":(n=>["tdm","ffa"].includes(id)?"First to "+n+" kills":n+" points")
    (matchTerms({target:75},id,MODES[id]??{goal:200}).goal);
  for (const map of ["testsite","neorebirth"]) {
    click("select:map"); click("pick:"+map); click("select:mode");
    for (const id of modes) {
      const [,cls,,tile]=button("pick:"+id), battle=battles.includes(id);
      assert.equal(cls.split(" ").includes("battle"),battle,id);
      const moved=id==="resurgence" && map==="testsite"?"neorebirth":map;
      assert.deepEqual([...tile.matchAll(/class="lead">([^<]+)/g)].map(m=>m[1]),[playerCap(moved,id)+"P max",goal(id)],map+" "+id);
      assert.match(tile,/class="format">(Teams|Squads|Solo) · (Respawn|One life|Redeploy)</);
    }
    click("cancel");
  }
  const card=()=>el.innerHTML.match(/<div class="feature playlist( battle)?">/), line=()=>text(button("select:mode")[3].match(/class="feature-meta">([\s\S]*)<\/span><\/span>/)[1]);
  click("select:map"); click("pick:neorebirth");
  for (const [id,wanted] of Object.entries({tdm:"6v6 · First to 75 kills",ffa:"Solo · First to 38 kills",hardpoint:"Moving zone · 300 points",
    domination:"Three flags · 300 points",br:"One life · Supply drops · 50P",resurgence:"Squad respawn · Supply drops · 48P"})) {
    click("select:mode"); click("pick:"+id);
    assert.equal(!!card()[1],battles.includes(id),id);
    assert.equal(line(),wanted);
  }
});

test("the dock keeps every control in its order, and the operator plate names the primary in hand",t=>{
  const {click,button,profile,lobby,actions}=menu(t);
  const nav=["page:home","page:loadout","page:settings"], cards=["previous:map","select:map","cycle:map","previous:mode","select:mode","cycle:mode"];
  const local=[...cards,"cycle:difficulty","rules","play","ranked"];
  const dock=()=>{ const all=actions(); return all.slice(all.indexOf("queue:online")+1); };
  assert.deepEqual(actions().slice(0,3),nav);
  assert.deepEqual(dock(),local);
  assert.equal(text(button("rules")[3]),"Match Rules · 7m · 75 Kills · Auto");
  assert.match(button("rules")[2],/aria-label="Match Rules · 7m · 75 Kills · Auto"/);
  click("queue:online");
  assert.deepEqual(dock(),[...cards,"cycle:difficulty","rules","copy","friend","cycle:team","servers","online"]);
  assert.equal(text(button("servers")[3]),"Server browser ›");
  click("queue:local");
  for (const primary of Object.keys(WEAPONS).filter(id=>["ar","smg","mk"].includes(WEAPONS[id].class))) {
    profile.loadout.primary=primary;
    lobby.update({profile});
    const plate=button("studio")[3];
    assert.match(plate,/Vex[\s\S]*Active operator[\s\S]*class="op-kit"[\s\S]*Change ›/);
    assert.ok(plate.includes("<b>"+WEAPONS[primary].name.replace(/&/g,"&amp;")+"</b>"),primary);
  }
});

// Run after npm run build. Only BZ_WAVE39B_CAPTURE=1 updates the three proofs.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const skip=!chrome || !existsSync("dist/blockzero.html");
async function browser(t,settings={}) {
  const server=await preview({preview:{host:"127.0.0.1",port:0},logLevel:"error"});
  const dir=mkdtempSync(join(tmpdir(),"bz-39b-")), errors=[], pending=new Map();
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
      if (method==="Log.entryAdded" && (params.entry.level==="error" || /GL_INVALID|WebGL: (?:INVALID|OUT_OF_MEMORY|CONTEXT_LOST)/i.test(params.entry.text))) errors.push(params.entry.text);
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
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify(
    {...fromRemote(null,{name:"Raven",settings:{master:0,...settings}}),look:8,xp:6500}))});`});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  async function until(expression,ms=120000) {
    for (const end=Date.now()+ms; Date.now()<end; await delay(100)) {
      assert.deepEqual(errors,[]);
      if (await run(expression).catch(()=>false)) return;
    }
    throw Error("timed out: "+expression);
  }
  async function viewport(width,height) {
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<1000});
    await send("Emulation.setTouchEmulationEnabled",{enabled:width<1000});
  }
  await viewport(1280,720);
  // A headless tab has no focus of its own; with this, focus moves and shows the way it does for a keyboard.
  await send("Emulation.setFocusEmulationEnabled",{enabled:true});
  await send("Page.navigate",{url:server.resolvedUrls.local[0]+"blockzero.html"});
  // The photographs arrive after the menu and take the place of the drawn postcards.
  await until('!!document.querySelector(".stage")?.blockzero?.lobby && !!document.querySelector(".arena img")');
  await run(`
    window.one=s=>document.querySelector(s);
    window.control=id=>one('.lobby [data-do="'+id+'"]');
    window.game=one(".stage").blockzero;
    window.nextPaint=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))));
    document.fonts.ready.then(nextPaint)`);
  assert.match(await run(`(()=>{
    const gl=game.theatre.renderer.getContext();
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  })()`),/SwiftShader/);
  const click=id=>run(`control("${id}").click(); nextPaint()`);
  const capture=async name=>{
    if (process.env.BZ_WAVE39B_CAPTURE!=="1") return;
    const out=new URL("../docs/performance/blockzero-wave39b/",import.meta.url);
    mkdirSync(out,{recursive:true});
    await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:1,y:1});
    await run("Promise.all([...document.querySelectorAll('.lobby img')].map(i=>i.decode())).then(nextPaint)");
    await delay(1200);   // the sheen on Play has passed
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:92});
    writeFileSync(new URL(name+".webp",out),Buffer.from(data,"base64"));
  };
  return {send,run,until,errors,viewport,click,capture};
}

// Everything that could be wrong with a screen: sideways spill, cut words, and a control that something else answers for.
function inspect() {
  const box=n=>n.getBoundingClientRect(), shown=n=>box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const dialog=one(".selector"), root=dialog??one(".lobby");
  const spill=[document.documentElement,document.body,...document.querySelectorAll(".stage,.lobby,.lobby nav,.lobby main,.home,.setup,.feature,.feature-main,.feature-text,.selector,.selection,.arena-grid,.arena-tile,.mode-tile,.intel,.plan,.map-key,.intel-head,.traits,.room,.bz-invites")]
    .filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth).map(n=>[n.className||n.tagName,n.scrollWidth-n.clientWidth]);
  const cut=[...root.querySelectorAll("button,strong,h2,.tier,.tile-tags,.kicker,.format,.pitch,.traits span,.feature-meta b,.op-kit b,.details")]
    .filter(n=>shown(n) && n.clientWidth && (n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+3 && n.matches("button,.feature-meta b")))
    .map(n=>(n.dataset.do??n.className)+": "+n.textContent.trim());
  // Press each control at its middle and near its corners, scrolling to it first like a player would.
  const covered=[], scrolled=[...root.querySelectorAll("main,.selection,.kit")].map(n=>[n,n.scrollTop]);
  for (const b of [...root.querySelectorAll("button,input")].filter(shown)) {
    b.scrollIntoView({block:"nearest",inline:"nearest"});
    const r=box(b), x=Math.min(6,r.width/4), y=Math.min(6,r.height/4);
    for (const [u,v] of [[r.left+r.width/2,r.top+r.height/2],[r.left+x,r.top+y],[r.right-x-8,r.top+y],[r.left+x,r.bottom-y],[r.right-x-8,r.bottom-y]])
      if (document.elementFromPoint(u,v)?.closest("button,input")!==b) { covered.push((b.dataset.do??b.dataset.field)+" under "+(document.elementFromPoint(u,v)?.className||"nothing")); break; }
  }
  for (const [n,top] of scrolled) n.scrollTop=top;
  // No two controls of the dock or the top bar share a pixel.
  const overlap=[], all=dialog?[]:[...root.querySelectorAll("nav button,.home button,.home input")].filter(shown).map(n=>[n,box(n)]);
  for (const [i,[a,p]] of all.entries()) for (const [b,q] of all.slice(i+1))
    if (Math.min(p.right,q.right)>Math.max(p.left,q.left)+.5 && Math.min(p.bottom,q.bottom)>Math.max(p.top,q.top)+.5) overlap.push(a.dataset.do+" / "+b.dataset.do);
  return {spill,cut,covered,overlap};
}
const clean={spill:[],cut:[],covered:[],overlap:[]};
const sizes=[[1920,1080],[1280,720],[390,844],[320,568],[844,390],[640,320]];

test("SwiftShader built /blockzero.html: Home and both selectors fit, answer and stay clear at six sizes",{skip,timeout:480000},async t=>{
  const {run,errors,viewport,click,capture}=await browser(t,{graphics:"auto"});
  // This machine draws in software, so Home shows the cover art. The plans must still be there.
  assert.equal(await run('one(".stage").dataset.hero'),"cover");
  const fits=async label=>{
    await run("nextPaint()");
    assert.deepEqual(await run("("+inspect+")()"),clean,label);
    assert.deepEqual(errors,[],label);
  };
  const sign=()=>run(`(()=>{
    const b=one("nav .connection"), r=b.getBoundingClientRect();
    return {size:r.width>=44 && r.height>=44,inside:r.left>=0 && r.right<=innerWidth && r.top>=0,
      hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest("button")===b,label:b.getAttribute("aria-label"),
      eyes:b.matches(".guest")?getComputedStyle(b,"::before").backgroundImage.includes("favicon.svg"):null,name:b.innerText.replace(/\\s+/g," ").trim()};
  })()`);
  const plan=where=>run(`(()=>{
    const c=one("${where} canvas");
    return [getComputedStyle(c).visibility,c.clientWidth>0 && c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data[3]===255];
  })()`);
  for (const [width,height] of sizes) {
    const where=width+"×"+height;
    await viewport(width,height);
    await run("nextPaint()");
    assert.deepEqual(await run("[innerWidth,innerHeight]"),[width,height]);
    for (const signed of [false,true]) {
      await run(`game.lobby.update(${signed?'{user:{handle:"raven_zero",displayName:"Raven"},sync:"Synced"}':"{user:null}"}); nextPaint()`);
      const s=await sign();
      assert.deepEqual([s.size,s.inside,s.hit],[true,true,true],where+" account "+JSON.stringify(s));
      if (signed) { assert.match(s.name,/^@raven_zero ?Synced$/i); assert.equal(s.label,"Connected · @raven_zero · Synced"); }
      else { assert.equal(s.label,"Connect BotBento"); assert.equal(s.eyes,true); }
      await fits(where+" Home "+(signed?"signed in":"as guest"));
    }
    await run("game.lobby.update({user:null}); nextPaint()");

    // Play, or Quick Play, is in sight without scrolling in each of the three docks.
    for (const dock of ["local","online","battle"]) {
      if (dock==="battle") { await click("queue:local"); await click("select:mode"); await click("pick:resurgence"); }
      else await click("queue:"+dock);
      const cta=await run(`(()=>{const r=one(".home .cta").getBoundingClientRect();return {seen:r.top>=0 && r.bottom<=innerHeight,tall:r.height};})()`);
      assert.ok(cta.seen && cta.tall>=28,where+" "+dock+" "+JSON.stringify(cta));
      const accent=await run('getComputedStyle(one(".playlist .insignia")).color');
      assert.equal(accent,dock==="battle"?"rgb(255, 184, 74)":"rgb(79, 233, 218)",where+" "+dock);
      await fits(where+" "+dock);
    }
    await click("select:mode"); await click("pick:tdm");

    // Wherever the facts have plates, every arena shows all of them: none is dropped for want of room.
    for (const id of arenas) {
      await click("select:map"); await click("pick:"+id);
      const lost=await run(`(()=>{
        const row=one(".arena .feature-meta"), r=row.getBoundingClientRect();
        if (getComputedStyle(row).display!=="flex") return [];
        if (Math.abs(one(".arena .biome").getBoundingClientRect().left-one(".arena strong").getBoundingClientRect().left)>1) return ["biome tag off the name's edge"];
        return [...row.querySelectorAll("b:not(.biome)")].filter(b=>{const q=b.getBoundingClientRect();return q.bottom>r.bottom+1 || q.right>r.right+1;}).map(b=>b.textContent);
      })()`);
      assert.deepEqual(lost,[],where+" "+id);
      await fits(where+" "+id);
    }
    const visible=await run('one(".arena canvas").clientWidth>0');
    if (visible) assert.deepEqual(await plan(".arena"),["visible",true],where);

    await click("select:map");
    assert.equal(await run('document.querySelectorAll(".arena-tile img").length'),arenas.length);
    assert.deepEqual(await plan(".intel"),["visible",true],where+" blueprint over the cover art");
    await fits(where+" arenas");
    // The legend names vehicles only for a plan that has them, and the picture follows the focus, not the choice.
    for (const [id,rides] of [["depot",false],["neorebirth",true]]) {
      await run(`control("pick:${id}").focus({preventScroll:true}); nextPaint()`);
      assert.deepEqual(await run('[one(".intel canvas").dataset.blueprint,one(".map-key .tag-ride").getBoundingClientRect().width>0]'),[id,rides],where);
    }
    await fits(where+" Neo Rebirth intel");
    if (width===1920) { await click("pick:neorebirth"); await click("select:map"); await capture("lobby-map-selector-1920"); }
    await click("cancel");

    await click("select:mode");
    const tiles=await run('[...document.querySelectorAll(".mode-tile")].map(n=>[n.dataset.do.slice(5),getComputedStyle(n.querySelector(".insignia")).color])');
    assert.deepEqual(tiles,modes.map(id=>[id,battles.includes(id)?"rgb(255, 184, 74)":"rgb(79, 233, 218)"]));
    await fits(where+" modes");
    const close=await run('(()=>{const b=control("cancel").getBoundingClientRect(),d=one(".selector header").getBoundingClientRect();return Math.round(d.right-b.right);})()');
    assert.equal(close,0,where+" the close button keeps to the corner");
    await click("cancel");
    await click("select:map"); await click("pick:testsite");
    t.diagnostic(where+" · guest and signed in, three docks, twelve arenas, both selectors · 0px overflow · nothing covered · no console or HTTP errors");
  }
});

test("SwiftShader: Play lights up without moving when motion is reduced, and the operator keeps the stage",{skip,timeout:480000},async t=>{
  // An explicit preset skips the software cover, so the 3D operator behind the menu is live.
  const {send,run,until,errors,viewport,click,capture}=await browser(t,{graphics:"medium"});
  await until('!!game.theatre.post?.overlay && !one(".stage").dataset.hero');
  const moving=()=>run(`(()=>{
    const cta=one(".home .cta"); cta.blur();
    const rest=getComputedStyle(cta).filter; cta.focus();
    const lit=getComputedStyle(cta).filter;
    const is=[getComputedStyle(cta,"::after").transitionDuration!=="0s",getComputedStyle(cta.querySelector("svg")).transitionDuration!=="0s",cta.matches(":focus-visible") && lit!==rest];
    cta.blur();
    return is;
  })()`);
  const motion=value=>send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value}]});
  await motion("no-preference");
  assert.deepEqual(await moving(),[true,true,true]);
  await motion("reduce");
  assert.deepEqual(await moving(),[false,false,true],"the system setting");
  await motion("no-preference");
  await click("page:settings"); await click("group:Gameplay & HUD"); await click("toggle:motion"); await click("page:home");
  assert.deepEqual(await moving(),[false,false,true],"the game's own setting");
  await click("page:settings"); await click("toggle:motion"); await click("page:home");

  for (const [width,height,name] of [[1920,1080,"lobby-home-desktop-1920"],[1280,720],[390,844,"lobby-home-mobile-390"]]) {
    await viewport(width,height);
    await run("nextPaint()");
    const stage=await run(`(()=>{
      const box=q=>one(q).getBoundingClientRect(), plate=box(".studio"), hero=box(".champion"), dock=box(".setup"), bar=box(".framing"), nav=box("nav");
      const meets=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left) && Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
      const middle=document.elementFromPoint(hero.left+hero.width/2,hero.top+hero.height/2);
      return {free:!!middle?.closest(".champion"),clash:[dock,bar,nav].some(r=>meets(plate,r)),beside:plate.right<=hero.left+hero.width*.38,
        gun:one(".op-kit").innerText.trim(),shown:one(".op-kit svg").getBoundingClientRect().width>0};
    })()`);
    assert.deepEqual(stage,{free:true,clash:false,beside:true,gun:WEAPONS[defaultLoadout().primary].name,shown:true},width+"×"+height);
    assert.deepEqual(await run("("+inspect+")()"),clean,width+"×"+height);
    assert.equal(await run("game.theatre.renderer.getContext().getError()"),0);
    assert.deepEqual(errors,[]);
    if (name) { await run("document.activeElement?.blur()"); await capture(name); }
  }
});
