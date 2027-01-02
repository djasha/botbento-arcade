// Wave 40D — the online screens: server cards, the way in by code, the room panel, and joins that wait or fail.
// The built page runs on its production origin. Everything it asks for is answered here; nothing leaves the machine.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { preview } from "vite";
import { PROFILE_KEY, fromRemote } from "../src/games/blockzero/profile.js";
import { mergeProfile } from "../worker/fps-profile.js";

const origin="https://arcade.botbento.com", app="https://app.botbento.com";
const sizes=[[1920,1080],[1280,720],[390,844],[320,568],[844,390],[568,320]];
const code=(n,region="weur")=>"bz_"+region+"_"+String(n).padStart(32,"3f9a1c7b");
const room=(n,region,map,mode,humanCount,botCount,maxPlayers,more={})=>({roomId:code(n,region),map,mode,region,maxPlayers,rules:{difficulty:"standard",minutes:10},
  botFill:true,voiceMode:"team",visibility:"public",humanCount,botCount,closed:false,hasPasscode:false,open:humanCount<maxPlayers,...more});
const rooms=[room(1,"weur","neonquay","hardpoint",9,3,12),room(2,"me","neorebirth","resurgence",41,55,100,{rules:{difficulty:"hardened",squadSize:4,minutes:15},squadSize:4}),
  room(3,"enam","depot","tdm",6,6,12),room(4,"apac","coastalmeridian","br",62,38,100,{rules:{difficulty:"expert",squadSize:2},squadSize:2,voiceMode:"all"}),
  room(5,"weur","skydeck","domination",4,8,16,{rules:{difficulty:"hardened",minutes:15}}),room(6,"weur","spiredistrict","tdm",12,0,12),
  room(7,"eeur","froststation","ffa",0,11,12,{voiceMode:"off"})];
/** How long a probe to each region takes. The gaps around the grades leave room for a busy machine. */
const far={weur:4,me:4,eeur:4,enam:78,apac:190};
const grades=rooms.map(r=>far[r.region]<60?"good":far[r.region]<=120?"fair":"poor").sort().join();
const mine={...room(9,"weur","neonquay","hardpoint",0,0,12),visibility:"private",rules:{difficulty:"hardened",minutes:10},ticket:"ADMISSION"};

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const skip=!chrome || !existsSync("dist/blockzero.html");

/** The page with its service. framed: inside a BotBento page that does not let it submit forms. */
async function open(t,{framed=false}={}) {
  const server=await preview({preview:{host:"127.0.0.1",port:0},logLevel:"error"}), base=server.resolvedUrls.local[0];
  const dir=mkdtempSync(join(tmpdir(),"bz-40d-")), errors=[], pending=new Map();
  // answer: what the service says to a join. Null never answers, "offline" cuts the line.
  const service={list:rooms,calls:[],answer:null};
  const child=spawn(chrome,["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking","--disable-extensions","--mute-audio",
    "--disable-features=IsolateSandboxedIframes","--host-resolver-rules=MAP * ~NOTFOUND","--remote-debugging-pipe","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","ignore","pipe","pipe"],env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let buffer="", sequence=0, sessionId, context, profile=mergeProfile(null,{displayName:"Raven"});
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence;
    pending.set(id,{resolve,reject});
    child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+"\0");
  });
  async function respond({requestId,request}) {
    const url=new URL(request.url), fulfil=(status,body="",headers=[])=>send("Fetch.fulfillRequest",{requestId,responseCode:status,
      responseHeaders:headers,body:Buffer.from(body).toString("base64")});
    const json=(data,status=200)=>fulfil(status,JSON.stringify(data),[{name:"content-type",value:"application/json"}]);
    if (url.origin===app) return fulfil(200,`<!doctype html><title>BotBento</title><body style="margin:0"><iframe sandbox="allow-scripts allow-same-origin" allow="focus-without-user-activation"
      src="${origin}/blockzero.html" style="border:0;width:100vw;height:100vh;display:block"></iframe>`,[{name:"content-type",value:"text/html"}]);
    if (url.origin!==origin) return send("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
    if (!url.pathname.startsWith("/v1/")) {
      const res=await fetch(base+url.pathname.slice(1)+url.search);
      return fulfil(res.status,Buffer.from(await res.arrayBuffer()),[{name:"content-type",value:res.headers.get("content-type")??"application/octet-stream"}]);
    }
    const path=url.pathname.slice(8), body=request.postData?JSON.parse(request.postData):null;
    if (path.startsWith("servers/ping/")) { await delay(far[path.split("/").at(-1).split("_")[1]]); return fulfil(204); }
    if (path==="profile") return json(profile=mergeProfile(profile,body??{}));
    if (path==="access") return json({access:"a".repeat(32)});
    if (path==="servers" && !body) return json({servers:service.list});
    service.calls.push([path,body]);
    const answer=service.answer?.(path,body);
    if (answer==="offline") return send("Fetch.failRequest",{requestId,errorReason:"InternetDisconnected"});
    if (answer) return json(answer,answer.status);
  }
  child.stdio[4].setEncoding("utf8").on("data",chunk=>{
    const messages=(buffer+chunk).split("\0");
    buffer=messages.pop();
    for (const message of messages) {
      const {id,method,params,result,error}=JSON.parse(message);
      if (method==="Fetch.requestPaused") void respond(params).catch(e=>{ if (!/Chrome exited|interception/i.test(e.message)) errors.push("service: "+e.message); });
      if (method==="Runtime.executionContextCreated" && framed && params.context.auxData?.isDefault && params.context.origin===origin) context=params.context.id;
      if (method==="Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description??params.exceptionDetails.text);
      if (method==="Runtime.consoleAPICalled" && params.type==="error") errors.push(params.args.map(a=>a.value??a.description).join(" "));
      if (method==="Log.entryAdded" && params.entry.level==="error") errors.push(params.entry.text+" "+(params.entry.url??""));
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
  await send("Fetch.enable",{patterns:[{urlPattern:"*"}]});
  // A match or squad line opens and then says nothing, until a test lets go of it.
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`if (location.origin===${JSON.stringify(origin)}) {
    localStorage.setItem("${PROFILE_KEY}",${JSON.stringify(JSON.stringify({...fromRemote(null,{name:"Raven",settings:{master:0}}),look:8,xp:6500}))});
    window.lines=[]; window.sent=0; addEventListener("submit",()=>sent++,true);
    window.WebSocket=class extends EventTarget {
      constructor(url) {super(); this.url=url; this.readyState=0; lines.push(this); setTimeout(()=>{this.readyState=1; this.onopen?.({});});}
      send() {} close() {this.readyState=3;}
    };
    window.later=(ms=0)=>new Promise(done=>setTimeout(done,ms));
    window.nextPaint=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))));
    window.$=q=>ui.querySelector(q);
    window.use=el=>{window.host=el; window.ui=el.shadowRoot; return true;};
    window.findBrowser=()=>{const el=[...document.querySelector(".stage").children].find(n=>n.shadowRoot && !n.hidden); return !!el && use(el) && !/Finding/.test($("#list").textContent);};
  }`});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true,userGesture:true,...(context && {contextId:context})});
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  async function until(expression,ms=20000) {
    for (const end=Date.now()+ms; Date.now()<end; await delay(40)) if (await run(expression).catch(()=>false)) return;
    throw Error("timed out: "+expression+"\n"+errors.join("\n"));
  }
  async function viewport(width,height) {
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<1000});
    await send("Emulation.setTouchEmulationEnabled",{enabled:width<1000});
    await run("host.scrollTop=0; nextPaint()").catch(()=>{});
  }
  await viewport(1280,720);
  await send("Emulation.setFocusEmulationEnabled",{enabled:true});
  await send("Page.navigate",{url:framed?app+"/arcade":origin+"/blockzero.html"});
  await until('!!document.querySelector(".stage")?.blockzero?.lobby && !!document.querySelector(\'.lobby [data-do="queue:online"]\')',60000);
  /** From Home to the server browser, as a player goes. */
  const servers=async()=>{
    await run(`document.querySelector('.lobby [data-do="queue:online"]').click(); nextPaint()`);
    await until(`document.querySelector('.lobby [data-do="servers"]')?.click(),findBrowser()`);
    await run('$("#mode").value=""; $("#mode").onchange(); document.fonts.ready.then(nextPaint)');
  };
  await servers();
  // The first probes compete with the page itself for the processor. Measure again until the line is alone.
  await until(`(()=>{const seen=$("#refresh").disabled?"":[...ui.querySelectorAll(".row output")].map(o=>o.dataset.ping).sort().join();
    if (seen===${JSON.stringify(grades)}) return true; if (!$("#refresh").disabled) $("#refresh").click();})()`);
  const capture=async name=>{
    if (process.env.BZ_WAVE40D_CAPTURE!=="1") return;
    const out=new URL("../docs/performance/blockzero-wave40d/",import.meta.url);
    mkdirSync(out,{recursive:true});
    await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:1,y:1});
    await run("ui.activeElement?.blur(); host.scrollTop=0; later(400).then(nextPaint)");
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:92});
    writeFileSync(new URL(name+".webp",out),Buffer.from(data,"base64"));
  };
  /** The browser logs a request that fails on purpose. Everything else stays an error. */
  const expected=pattern=>{ for (let i=errors.length;i--;) if (pattern.test(errors[i])) errors.splice(i,1); };
  return {send,run,until,errors,expected,service,viewport,servers,capture};
}

// Everything that could be wrong with a screen: sideways spill, cut words, and controls in each other's way.
function inspect() {
  const box=n=>n.getBoundingClientRect(), shown=n=>n.checkVisibility() && n.getClientRects().length>0, name=n=>n.id||n.getAttribute("aria-label")||n.textContent.trim();
  const root=ui.querySelector("dialog[open]")??ui.querySelector("main"), all=q=>[...root.querySelectorAll(q)].filter(shown);
  const controls=all("button,select,input:not([type=checkbox]):not([type=radio]),label.check,summary,a");
  const wide=all("*").filter(n=>box(n).right>innerWidth+.5 || box(n).left<-.5).map(name);
  const cut=all("button,h1,h2,h3,b,em,output,code,select").filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+1).map(name);
  const small=controls.filter(n=>box(n).height<43.5 || box(n).width<43.5).map(name);
  const overlap=[], places=controls.map(n=>[n,box(n)]);
  for (const [i,[a,p]] of places.entries()) for (const [b,q] of places.slice(i+1))
    if (Math.min(p.right,q.right)>Math.max(p.left,q.left)+.5 && Math.min(p.bottom,q.bottom)>Math.max(p.top,q.top)+.5) overlap.push(name(a)+" / "+name(b));
  // Scroll to each control like a player would. Whatever answers at its middle has to be the control itself.
  const top=host.scrollTop, covered=controls.filter(n=>{
    n.scrollIntoView({block:"center"});
    const r=box(n), x=r.left+r.width/2, y=r.top+r.height/2, hit=ui.elementFromPoint(x,y);
    return !(n===hit || n.contains(hit)) || document.elementFromPoint(x,y)!==host;
  }).map(name);
  host.scrollTop=top;
  return {overflow:[host.scrollWidth-host.clientWidth,document.documentElement.scrollWidth-innerWidth],wide,cut,small,overlap,covered};
}
const clean={overflow:[0,0],wide:[],cut:[],small:[],overlap:[],covered:[]};
async function fits({run,viewport,errors},label,each) {
  for (const [width,height] of sizes) {
    await viewport(width,height);
    assert.deepEqual(await run("("+inspect+")()"),clean,label+" at "+width+"×"+height);
    assert.deepEqual(errors,[],label+" at "+width+"×"+height);
    await each?.(width,height);
  }
  await viewport(1280,720);
}
const mint="rgb(79, 233, 218)", gold="rgb(255, 184, 74)", emerald="rgb(93, 242, 162)";

test("SwiftShader built /blockzero.html: server cards, joins that wait or fail, and an empty directory",{skip,timeout:240000},async t=>{
  const page=await open(t), {run,until,errors,expected,service,viewport,capture,send}=page;
  const cards=await run(`[...ui.querySelectorAll(".row")].map(r=>{
    const q=s=>r.querySelector(s), c=q("canvas"), [join,watch]=r.querySelectorAll("button"), part=e=>Math.round(e.getBoundingClientRect().width/q(".meter").getBoundingClientRect().width*100);
    return {map:q("b").textContent,mode:q(".mode").textContent,accent:getComputedStyle(q(".mode")).color,ping:q("output").dataset.ping,ms:/^~\\d+ ms$/.test(q("output").textContent),
      digits:getComputedStyle(q("output")).fontVariantNumeric,plan:c.dataset.plan.split(" ")[0],drawn:c.width>=c.clientWidth && c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data[3]===255,
      seats:q(".seats span").textContent,bar:[...q(".meter").children].map(part),join:[join.textContent,join.disabled,getComputedStyle(join).borderStyle],watch:[watch.textContent,watch.disabled],
      louder:getComputedStyle(join).backgroundImage!=="none" && getComputedStyle(watch).backgroundImage==="none"};
  })`);
  const card=(map,plan,mode,accent,ping,seats,bar,join=["Join",false,"solid"])=>({map,mode,accent,ping,ms:true,digits:"tabular-nums",plan,drawn:true,seats,bar,join,watch:["Watch",false],louder:join[0]==="Join"});
  assert.deepEqual(cards.sort((a,b)=>a.map<b.map?-1:1),[
    card("Bento Depot","depot","Team Deathmatch",mint,"fair","6 humans + 6 bots / 12",[50,50]),
    card("Coastal Meridian","coastalmeridian","Battle Royale",gold,"poor","62 humans + 38 bots / 100",[62,38]),
    card("Frost Station","froststation","Free for All",mint,"good","0 humans + 11 bots / 12",[0,92]),
    card("Neo Rebirth","neorebirth","Resurgence BR",gold,"good","41 humans + 55 bots / 100",[41,55]),
    card("Neon Quay","neonquay","Hardpoint",mint,"good","9 humans + 3 bots / 12",[75,25]),
    card("Skydeck","skydeck","Domination",mint,"good","4 humans + 8 bots / 16",[25,50]),
    card("Spire District","spiredistrict","Team Deathmatch","rgb(127, 146, 155)","good","12 humans + 0 bots / 12",[100,0],["Full",true,"dashed"]),
  ]);
  assert.equal(await run(`$('[data-room="${code(3,"enam")}"] small').textContent`),"Team voice · Standard bots · 10 min");
  await fits(page,"servers",async width=>{
    if (width===1920) await capture("cloud-server-browser-1920");
    if (width===390) await capture("cloud-server-browser-mobile-390");
    // The bar always says what a code is before anybody presses Join.
    await run(`$("#code").value="#watch=${code(4,"apac")}"; $("#code").oninput(); nextPaint()`);
    assert.deepEqual(await run('[$("#code").dataset.state,$("#code-hint").textContent]'),["ok","✓ Spectate link · Asia Pacific · opens as a spectator"]);
    assert.deepEqual(await run("("+inspect+")()"),clean);
    await run('$("#code").value="friday night"; $("#code").oninput()');
    assert.deepEqual(await run('[$("#code").dataset.state,$("#code-error").textContent,/Not a room code yet/.test($("#code-hint").textContent)]'),["part","",true]);
    await run('$("#code").value=""; $("#code").oninput()');
    assert.deepEqual(await run('[$("#code").dataset.state,$("#code-hint").textContent]'),["",""]);
  });

  // Waiting. The strip names the place, and Cancel is the one thing left to press.
  await run('window.start=$(\'[data-room="'+code(1)+'"] button\'); start.focus(); start.click(); later(60)');
  const strip=()=>run(`[$("#notice").textContent,$("#notice").title,getComputedStyle($("#notice"),"::after").content,$("#notice button")?.getAttribute("aria-label")??null,$("#recover").hidden]`);
  assert.deepEqual(await strip(),["Connecting…","Neon Quay · Hardpoint · Western Europe",'"Neon Quay · Hardpoint · Western Europe"',"Cancel",true]);
  await fits(page,"connecting");
  assert.ok(await run('[...ui.querySelectorAll(".row button"),$("#quick"),$("#create")].every(b=>b.disabled)'));
  // Motion: the strip sweeps, unless the system or the game's own switch asks for stillness.
  const moving=async()=>{ await delay(250); return run('ui.getAnimations().filter(a=>a.playState==="running").length'); };
  const motion=value=>send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value}]});
  await motion("no-preference"); assert.ok(await moving()>0,"a sweep");
  await motion("reduce"); assert.equal(await moving(),0,"the system setting");
  assert.equal(await run('getComputedStyle($(".row")).transitionDuration'),"0s");
  await motion("no-preference");
  await run('host.classList.add("still")'); assert.equal(await moving(),0,"the game's own setting"); await run('host.classList.remove("still")');
  await run('$("#notice button").click()');
  assert.deepEqual(await run('[$("#link").getClientRects().length,start.disabled,ui.activeElement===start]'),[0,false,true],"cancelled, and the focus is back");

  // A line that drops says so calmly and offers the same way again.
  service.answer=()=>"offline"; service.calls.length=0;
  await run("start.click()"); await until('!$("#recover").hidden');
  expected(/servers\/join/);
  assert.deepEqual(await strip(),["Connection lost. Check your network and try again.","Neon Quay · Hardpoint · Western Europe",'"Neon Quay · Hardpoint · Western Europe"',null,false]);
  assert.equal(await run('$("#again").textContent'),"Reconnect");
  await fits(page,"reconnect");
  service.answer=()=>null;
  await run('$("#again").click(); later(60)');
  assert.deepEqual([(await strip()).at(-1),service.calls],[true,[["servers/join",{roomId:code(1)}],["servers/join",{roomId:code(1)}]]],"one press, the same room");
  await run('$("#notice button").click()');

  // An empty directory points at the two ways to start a match; a filter that hides everything points at itself.
  await run('$("#search").value="nowhere"; $("#search").oninput()');
  assert.match(await run('$("#list").textContent'),/No matching rooms.*Change the filter to see 7 more servers\..*Clear filters/);
  await run('$("#list button").click()'); assert.equal(await run('ui.querySelectorAll(".row").length'),7);
  service.list=[]; await run('$("#refresh").click()'); await until('!!$(".vacant")');
  assert.deepEqual(await run('[$(".vacant h3").textContent,...[...ui.querySelectorAll(".vacant button")].map(b=>b.textContent)]'),["No public matches right now","Quick Play →","Create server"]);
  await fits(page,"empty directory");
  await run('ui.querySelectorAll(".vacant button")[1].click(); nextPaint()');
  assert.ok(await run('$("#setup").open')); await fits(page,"create server");
  await run('$("#setup button").click(); $(".vacant button").click(); later(60)');
  assert.deepEqual([service.calls.at(-1)[0],await run('$(".vacant button").disabled')],["quickplay",true]);
  await run('$("#notice button").click()');
  assert.deepEqual(errors,[]);
});

test("SwiftShader: the room panel shows who is ready, and its main button is the right one for host and guest",{skip,timeout:240000},async t=>{
  const page=await open(t), {run,until,errors,expected,service,capture,servers}=page;
  // The built chunk once more, with a squad fed to it the way party.js reports one.
  await run(`(async()=>{
    window.game=host; game.hidden=true;
    const url=performance.getEntriesByType("resource").map(e=>e.name).find(n=>/cloud-lobby-[\\w-]+\\.js$/.test(n)), {createFpsLobby}=await import(url);
    window.did={ready:[],left:[],joined:[],copied:[]};
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{did.copied.push(text);}}});
    window.b=createFpsLobby({root:document.querySelector(".stage"),account:{listen(cb){cb(null);return ()=>{};},current:()=>null,signInHref:()=>"#"},url:location.origin,autoJoin:false,hidden:true,
      onReady:value=>did.ready.push(value),onLeave:id=>did.left.push(id),onJoin:async options=>{did.joined.push(options);}});
    use(document.querySelector(".stage").lastElementChild);
    await b.sync.ready;
    b.sync.save({builds:[{primary:0,secondary:4,attachments:0,secondaryAttachments:0},{name:"F2:Assault",primary:0,secondary:4,attachments:0,secondaryAttachments:0}]});
    b.show({difficulty:"standard",botCount:"auto"},"");
    window.member=(id,name,gun,ready,host=false)=>({id,name,gun,ready,host,look:1});
    window.people=()=>[...ui.querySelectorAll(".mate")].map(m=>m.matches(".open")?"open":[m.dataset.state,m.querySelector("b").textContent,m.querySelector("small").textContent.trim(),...[...m.querySelectorAll("em")].map(e=>e.textContent.replace(/~\\d+ ms/,"~ms"))].join("|"));
  })()`);
  await until(`[...ui.querySelectorAll(".row output")].length===7 && [...ui.querySelectorAll(".row output")].every(o=>o.dataset.ping!=="unknown")`);
  const button=()=>run('[$("#start").textContent,$("#muster").textContent]');
  await run(`b.showMatch(${JSON.stringify(mine)},{mine:true}); nextPaint()`);
  assert.deepEqual(await run("people()"),["host|Raven|F2 Assault · BX-14|Host|You|~ms|Team voice","open","open","open"],"alone, with room for three");
  assert.deepEqual(await button(),["Start match","Send the code or the link to bring friends in."]);
  assert.deepEqual(await run('[...$("#room-tags").children].map(e=>e.textContent)'),["Hardpoint","Western Europe","Private","Host · You"]);
  assert.equal(await run('$("#room-terms").textContent'),"12 seats · Hardened bots · 10 min");
  assert.ok(await run('$("#room-plan").dataset.plan.startsWith("neonquay ")'));
  assert.equal(await run('ui.innerHTML.includes("ADMISSION")'),false,"the ticket stays out of the page");

  await run(`b.squad({selfId:1,hostId:1,host:true,ready:false,count:4,members:[member(2,"Kestrel","koi9",true),member(3,"Juno-7","longbow",true),member(4,"Zephyr","nightjar",false)]},{state:"connected"}); nextPaint()`);
  assert.deepEqual(await run("people()"),["host|Raven|F2 Assault · BX-14|Host|You|~ms|Team voice","ready|Kestrel|Koi-9|Ready|Online|Team voice","ready|Juno-7|Longbow|Ready|Online|Team voice","waiting|Zephyr|Nightjar|Waiting|Online|Team voice"]);
  assert.deepEqual(await button(),["Start match","2 of 3 ready"]);
  assert.deepEqual(await run('[...ui.querySelectorAll(".state")].map(e=>getComputedStyle(e).color)'),[emerald,emerald,gold]);
  assert.ok(await run('getComputedStyle($(".mate[data-state=ready]")).boxShadow!=="none"'),"ready glows");
  await fits(page,"room",async(width,height)=>{
    if (width===1920) await capture("cloud-private-room-1920");
    if (width===390 || width>=1280) assert.ok(await run('$("#start").getBoundingClientRect().bottom<=innerHeight'),"Start is in sight at "+width+"×"+height);
    const wide=await run('(()=>{const w=q=>$(q).getBoundingClientRect().width; return w("#start")>=Math.max(w("#chat"),w("#copy"),w("#watch"),w("#leave"));})()');
    assert.ok(wide,"no button is wider than Start at "+width);
  });

  // Copying answers on the button itself.
  for (const [id,label,said] of [["copy-code","Copy code","Room code copied."],["copy","Copy invite link","Link copied."]]) {
    await run(`$("#${id}").click(); later(30)`);
    assert.deepEqual(await run(`[$("#${id}").textContent,$("#notice").textContent]`),["Copied ✓",said]);
    await until(`$("#${id}").textContent===${JSON.stringify(label)}`,5000);
  }
  assert.deepEqual(await run("did.copied"),[mine.roomId,origin+"/blockzero.html#fps="+mine.roomId+"&map=neonquay&mode=hardpoint"]);

  // The host's Start takes the squad along; a guest's button only tells the others.
  service.calls.length=0; service.answer=()=>mine;
  await run('$("#start").click()'); await until("did.joined.length===1");
  assert.deepEqual([service.calls,await run("[did.joined[0].room,did.joined[0].rally,did.joined[0].spectate]")],[[["servers/join",{roomId:mine.roomId}]],[mine.roomId,true,false]]);
  const guest=(ready,state="connected")=>run(`b.squad({selfId:2,hostId:1,host:false,ready:${ready},count:2,members:[member(1,"Nadia","bx14",false,true)]},{state:"${state}"}); nextPaint()`);
  await guest(false);
  assert.deepEqual(await button(),["Ready up","0 of 1 ready"]);
  assert.deepEqual((await run("people()")).slice(0,2),["host|Nadia|BX-14|Host|Online|Team voice","waiting|Raven|F2 Assault · BX-14|You|Waiting|~ms|Team voice"]);
  await run('$("#start").click()');
  await guest(true);
  assert.deepEqual(await button(),["Ready ✓","Everyone is ready."]);
  await run('$("#start").click()');
  assert.deepEqual(await run("[did.ready,did.joined.length]"),[[true,false],1]);
  await guest(true,"reconnecting");
  assert.match((await run("people()"))[1],/Reconnecting…/);

  // A rotation keeps the panel. A room the directory has forgotten takes it away, and so does leaving.
  await run('b.squad(null,{state:"idle"}); b.rotated("neorebirth","resurgence"); nextPaint()');
  assert.deepEqual(await run('[$("#room-name").textContent,$("#room-kind").textContent,getComputedStyle($("#room .mode")).color]'),["Neo Rebirth","Private room",gold]);
  service.answer=()=>({error:"Room expired",status:404});
  await run('$("#start").click()'); await until('$("#room").hidden');
  expected(/404/);
  assert.deepEqual(await run('[$("#notice").textContent,$("#recover").hidden]'),["Room expired",true]);
  await run(`b.showMatch(${JSON.stringify({...mine,visibility:"open"})}); $("#leave").click()`);
  assert.deepEqual(await run('[$("#room").hidden,did.left,ui.activeElement.id]'),[true,[mine.roomId],"quick"]);
  // The way there in the game itself: make a private room, lose the match, and come back to the browser.
  await run("b.destroy(); game.hidden=false; use(game)"); service.answer=()=>mine;
  await run('$("#create").click(); $("#setup [name=visibility]").value="private"; $("#setup [name=visibility]").onchange(); $("#setup [type=submit]").click()');
  await until("host.hidden");
  await until('(lines.filter(l=>l.url.includes("neonquay")).forEach(l=>l.onclose?.({code:4003})),/Could not/.test(document.querySelector(".lobby [role=status]")?.textContent))');
  await servers();
  assert.deepEqual(await run('[$("#room").hidden,$("#room-kind").textContent,$("#room-name").textContent,$("#room-code").textContent,$("#start").textContent,ui.innerHTML.includes("ADMISSION")]'),
    [false,"Private room","Neon Quay",mine.roomId,"Rejoin match",false]);
  assert.deepEqual(errors,[]);
});

test("SwiftShader: in a BotBento frame that blocks forms, a code joins and watches by Enter and by button",{skip,timeout:240000},async t=>{
  const {run,errors,expected,service,send,until}=await open(t,{framed:true});
  assert.ok(await run("parent!==window"));
  service.answer=()=>({error:"Passcode required",status:403}); service.calls.length=0;
  const closed=async(what,roomId)=>{
    await until('$("#locked").open');
    assert.deepEqual(service.calls.splice(0),[["servers/join",{roomId}]],what);
    await run('$("#locked button").click()');
  };
  const type=async text=>{ await run('$("#code").value=""; $("#code").focus()'); await send("Input.insertText",{text}); };
  const press=async(text,code,windowsVirtualKeyCode)=>{
    for (const type of ["keyDown","keyUp"]) await send("Input.dispatchKeyEvent",{type,key:code==="Enter"?code:text,code,windowsVirtualKeyCode,...(type==="keyDown" && {text})});
  };
  const enter=()=>press("\r","Enter",13);
  await type("not a code"); await enter();
  assert.deepEqual(await run('[$("#code-error").textContent,ui.activeElement.id]'),["That is not a room code or an invite link.","code"]);
  await type(code(5)); assert.equal(await run('$("#code-hint").textContent'),"✓ Room code · Western Europe"); await enter();
  await closed("Enter",code(5));
  await type(origin+"/blockzero.html#fps="+code(3,"enam")+"&map=depot&mode=tdm"); await run('$("#code-form [type=submit]").click()');
  await closed("the button",code(3,"enam"));
  await type(code(6)); await run('$("#code-watch").click()');
  await closed("Watch",code(6));
  expected(/status of 403/);
  // The page around the game has keys of its own. None of them may reach into a field or a button here.
  await run('$("#search").focus()'); await press("p","KeyP",80); await press(" ","Space",32); await press("e","KeyE",69);
  assert.equal(await run('$("#search").value'),"p e");
  await run('$("#hide-full").focus()'); await press(" ","Space",32);
  assert.equal(await run('$("#hide-full").checked'),true);
  await run('$("#create").focus()'); await press("\r","Enter",13);
  assert.equal(await run('$("#setup").open'),true);
  // No form was ever sent, so the frame had nothing to block and the page is still the same one.
  assert.deepEqual([await run("sent"),await run("location.hash"),errors],[0,"",[]]);
});
