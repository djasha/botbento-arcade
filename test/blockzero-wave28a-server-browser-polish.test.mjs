// The server browser: the best server first, a way in by code, and a way out of every join.
import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {build} from "vite";
import {matchesServer, readRoomCode, sortServers} from "../src/games/blockzero/cloud-lobby.js";
import {fpsChatUrl, fpsMatchCard} from "../src/invite.js";

const id=n=>"bz_weur_"+String(n).padStart(32,"0");
const room=(n,more={})=>({roomId:id(n),map:"depot",mode:"tdm",region:"weur",maxPlayers:12,rules:{difficulty:"hardened",minutes:10},
  voiceMode:"team",humanCount:3,botCount:5,closed:false,open:true,hasPasscode:false,...more});

test("servers: open first, then people, then the lowest known ping, then the fuller one",()=>{
  const rooms=[room(1,{open:false,humanCount:12}),room(2,{humanCount:0,region:"weur"}),room(3,{region:"apac",humanCount:9}),
    room(4,{region:"enam",humanCount:2}),room(5,{region:"weur",humanCount:2}),room(6,{region:"weur",humanCount:7}),room(7,{open:false,closed:true,humanCount:0})];
  const before=structuredClone(rooms), order=pings=>sortServers(rooms,pings).map(r=>Number(r.roomId.slice(8)));
  assert.deepEqual(order({weur:30,enam:90}),[6,5,4,3,2,1,7],"an unmeasured region comes after a slow one");
  assert.deepEqual(order({weur:200,enam:90,apac:0}),[3,4,6,5,2,1,7],"0 ms is a measurement");
  assert.deepEqual(order({}),[3,6,4,5,2,1,7],"nothing measured: the fuller one, equals keep their place");
  assert.deepEqual(rooms,before,"the list itself is not touched");
});
test("servers: the filter reads the map, mode, region, rules and room",()=>{
  const r=room(77,{roomId:id(77).replace("weur","enam"),map:"neonquay",mode:"hardpoint",region:"enam",rules:{difficulty:"expert",weapons:"snipers"},name:"Friday Night"});
  for (const query of ["neon","QUAY","hardpoint","enam","north america","expert","snipers","friday","  neon   expert ","team voice",r.roomId,"000077"])
    assert.ok(matchesServer(r,query),query);
  for (const query of ["depot","neon depot","weur","passcode","77"]) assert.equal(matchesServer(r,query),false,query);
  assert.ok(matchesServer({...r,hasPasscode:true},"passcode")); assert.ok(matchesServer(r,""));
});
test("codes: a bare code, both links and a chat link name a room, anything else does not",()=>{
  const card=fpsMatchCard(room(5));
  assert.deepEqual(readRoomCode("  "+id(5)+"\n"),{roomId:id(5),watch:false}); assert.deepEqual(readRoomCode("FRIDAY-7"),{roomId:"FRIDAY-7",watch:false});
  assert.deepEqual(readRoomCode(card.joinUrl),{roomId:id(5),watch:false}); assert.deepEqual(readRoomCode(card.watchUrl),{roomId:id(5),watch:true});
  assert.deepEqual(readRoomCode("#watch="+id(5)),{roomId:id(5),watch:true}); assert.deepEqual(readRoomCode("#fps="+id(5)),{roomId:id(5),watch:false});
  assert.deepEqual(readRoomCode(fpsChatUrl(card)),{roomId:id(5),watch:false});
  for (const text of [undefined,""," ","two words","https://arcade.botbento.com/blockzero.html","https://x.test/#fps=","#fps=a/b","#fps=<b>","%","a".repeat(65)])
    assert.equal(readRoomCode(text),null,String(text));
});

// The rest runs in Chromium, in a frame that may not submit forms, as BotBento embeds the Arcade.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const entry=`
  import {createFpsLobby} from "/src/games/blockzero/cloud-lobby.js";
  import {mergeProfile} from "/worker/fps-profile.js";
  const id=${id}, room=${room};
  const later=(ms=0)=>new Promise(done=>setTimeout(done,ms));
  const check=(ok,what)=>{if(!ok) throw Error(what);};
  const same=(a,b,what="")=>check(JSON.stringify(a)===JSON.stringify(b),what+" "+JSON.stringify(a)+" is not "+JSON.stringify(b));
  // Region by region: how long a probe takes.
  const far={weur:15,enam:85,apac:190};
  const rooms=()=>[room(1,{open:false,humanCount:12,botCount:0}),room(2,{humanCount:0}),room(3,{region:"apac",map:"neonquay",mode:"hardpoint",humanCount:9,botCount:1}),
    room(4,{region:"enam",humanCount:2}),room(5,{humanCount:6,hasPasscode:true}),room(6,{region:"me",map:"skydeck",humanCount:1,botCount:0}),room(7,{open:false,closed:true,humanCount:0})];
  async function open(more={}) {
    let profile=null; const calls=[], joins=[], log=[], s={calls,joins,log,servers:rooms(),clip:[],answer:null};
    const user={embedded:false,listen(cb){cb(null);return ()=>{};},current:()=>null,signInHref:()=>"#"};
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{if(s.deny)throw Error("denied");s.clip.push(text);}}});
    s.b=createFpsLobby({root:document.querySelector("main"),account:user,url:"https://api.test",autoJoin:false,hidden:true,onBack:()=>log.push("back"),
      onJoin:async(options,profile)=>{joins.push(options);s.b.hide();},
      fetchImpl:async(url,options)=>{
        const path=new URL(url).pathname.slice(8), body=options.body && JSON.parse(options.body);
        if (path.startsWith("servers/ping/")) {const region=path.split("/")[4].split("_")[1];await later(far[s.regions[path.split("/")[4]]]??0);
          return new Response(null,{status:s.regions[path.split("/")[4]] in far?204:503});}
        // A player has a profile before anything else. A join waits for it.
        if (path==="profile") return Response.json(profile=mergeProfile(profile,body??{}));
        calls.push([path,body]);
        const out=await (path==="servers" && !body?s.list?.()??{servers:s.servers}:new Promise(done=>{s.answer=done;}));
        return Response.json(out,{status:out.status??200});
      },...more});
    s.regions=Object.fromEntries(s.servers.map(r=>[r.roomId,r.region]));
    s.host=document.querySelector("main").lastElementChild; s.ui=s.host.shadowRoot;
    s.$=q=>s.ui.querySelector(q); s.rows=()=>[...s.ui.querySelectorAll(".row")].map(r=>Number(r.dataset.room.slice(8)));
    s.row=n=>s.$('[data-room="'+id(n)+'"]'); s.buttons=n=>[...s.row(n).querySelectorAll("button")];
    s.type=(q,text)=>{s.$(q).value=text;s.$(q).dispatchEvent(new Event("input",{bubbles:true}));};
    s.pick=(q,value)=>{s.$(q).value=value;s.$(q).dispatchEvent(new Event("change",{bubbles:true}));};
    s.actions=()=>[s.$("#quick"),s.$("#create"),s.$("#code-form button"),s.$("#code-watch"),...s.ui.querySelectorAll(".row button")];
    s.stop=()=>s.$("#notice button"); s.joined=n=>({roomId:id(n),map:"depot",mode:"tdm",maxPlayers:12,rules:{},ticket:"t",voiceMode:"team"});
    if (!more.closed) {s.b.show();await later(260);}
    return s;
  }
  const scenarios={
    async "rows are sorted, graded and complete"(s) {
      same(s.rows(),[5,4,3,6,2,1,7],"order");
      same([5,4,3,6].map(n=>s.row(n).querySelector("output").dataset.ping),["good","fair","poor","unknown"]);
      same([5,4,3,6].map(n=>getComputedStyle(s.row(n).querySelector("output")).color),["rgb(79, 233, 218)","rgb(255, 207, 107)","rgb(255, 107, 107)","rgb(185, 198, 202)"]);
      check(/^~\\d+ ms$/.test(s.row(5).querySelector("output").textContent),"ping text"); same(s.row(6).querySelector("output").textContent,"— ms");
      same(s.row(5).querySelector(".seats span").textContent,"6 humans + 5 bots / 12"); same(s.row(3).querySelector("b").textContent,"Neon Quay");
      same([...s.row(3).querySelectorAll(".tags em")].filter(e=>e.getClientRects().length).map(e=>e.textContent),["Hardpoint","APAC"]);
      check(/Passcode/.test(s.row(5).querySelector(".lock").textContent) && s.row(5).querySelector(".lock").getClientRects().length,"lock badge");
      const meter=s.row(5).querySelector(".meter"), [people,bots]=meter.children, part=e=>e.getBoundingClientRect().width/meter.getBoundingClientRect().width;
      check(Math.abs(part(people)-6/12)<.02 && Math.abs(part(bots)-5/12)<.02,"meter "+part(people)+" "+part(bots));
      same(s.buttons(1).map(b=>[b.textContent,b.disabled]),[["Full",true],["Watch",false]]); same(s.buttons(7).map(b=>b.textContent),["Closed","Watch"]); check(s.buttons(7)[0].disabled,"closed");
      same(s.$("#count").textContent,"7 servers · 30 players");
    },
    async "the filters combine and say what is left"(s) {
      s.type("#search","hardpoint apac"); same(s.rows(),[3]); same(s.$("#count").textContent,"1 server · 9 players");
      s.type("#search","skydeck"); same(s.$("#count").textContent,"1 server · 1 player");
      s.type("#search",""); s.$("#hide-full").click(); same(s.rows(),[5,4,3,6,2]);
      s.pick("#map","skydeck"); same(s.rows(),[6]); s.pick("#mode","ffa"); same(s.rows(),[]); same(s.$("#count").textContent,"0 matching servers"); check(/Quick Play/.test(s.$("#list").textContent),"empty list");
      s.pick("#mode",""); s.type("#search","nothing"); check(/Change the filter to see 1 more server\\./.test(s.$("#list").textContent),s.$("#list").textContent);
      s.pick("#map",""); s.type("#search",""); s.$("#hide-full").click(); same(s.rows().length,7);
    },
    async "refreshing shows and always ends"(s) {
      let done; s.list=()=>new Promise((yes,no)=>{done={yes,no};}); const button=s.$("#refresh"); button.focus(); button.click(); await later(40);
      check(button.disabled && button.textContent==="Refreshing…","busy"); same(s.$("#count").textContent,"7 servers · 30 players · Refreshing…"); same(s.rows().length,7,"the old list stays");
      // The rows stay the same elements, with the focus in them.
      const keep=s.row(4); s.buttons(4)[1].focus(); done.yes({servers:s.servers.filter(r=>r.roomId!==id(5)).map(r=>r.roomId===id(4)?{...r,humanCount:0}:r)}); await later(260);
      check(!button.disabled && button.textContent==="Refresh","ready again"); same(s.rows(),[3,6,2,4,1,7]); check(s.row(4)===keep && s.ui.activeElement===s.buttons(4)[1],"focus of a moved row");
      button.focus(); button.click(); await later(40); done.no(Error("offline")); await later(40);
      check(!button.disabled && button.textContent==="Refresh","ready after an error"); check(s.ui.activeElement===button,"focus comes back"); same(s.$("#count").textContent,"Unavailable"); check(/unavailable/i.test(s.$("#list").textContent),"says so");
      s.type("#search","depot"); check(/unavailable/i.test(s.$("#list").textContent),"a filter does not hide the reason"); s.type("#search","");
      s.list=null; button.click(); await later(260); same(s.rows().length,7);
    },
    async "a join can be cancelled and nothing else pressed meanwhile"(s) {
      const [start]=s.buttons(5); start.focus(); start.click(); await later(40);
      same(s.$("#notice").textContent,"Connecting…"); check(s.actions().every(b=>b.disabled),"all disabled"); const stop=s.stop(); check(stop && !stop.disabled && stop.getBoundingClientRect().width>60,"cancel is there");
      same(getComputedStyle(stop,"::before").content,'"Cancel"'); s.b.tell("News"); check(s.stop()===stop,"a message keeps it");
      s.type("#search","depot"); check(s.actions().every(b=>b.disabled),"new rows too"); s.type("#search",""); const late=s.answer; same(s.calls.at(-1),["servers/join",{roomId:id(5)}]); s.stop().click();
      same(s.$("#notice").textContent,""); same(s.actions().map(b=>b.disabled),[false,false,false,false,...s.rows().flatMap(n=>[n===1 || n===7,false])]); check(s.ui.activeElement===start,"focus returns");
      late(s.joined(5)); await later(20); same(s.joins,[],"a late answer"); check(!s.host.hidden && !s.stop(),"still here");
      s.$("#quick").click(); await later(20); s.answer({error:"No region is open",status:503}); await later(20); same(s.$("#notice").textContent,"No region is open"); check(!s.stop() && !s.$("#quick").disabled,"ready after an error");
      s.$("#quick").click(); await later(20); s.answer(s.joined(4)); await later(20); same(s.joins.map(j=>[j.room,j.spectate]),[[id(4),false]]); check(!s.$("#quick").disabled,"ready for the next visit");
    },
    async "watching, full and locked servers"(s) {
      s.buttons(1)[1].click(); await later(20); same(s.calls.at(-1),["servers/join",{roomId:id(1)}]); s.answer({error:"Passcode required",status:403}); await later(20);
      check(s.$("#locked").open && !s.stop(),"asks for the passcode"); s.$("#locked input").value="hunter2"; s.$("#locked [type=submit]").click(); await later(20);
      same(s.calls.at(-1),["servers/join",{roomId:id(1),passcode:"hunter2"}]); check(s.$("#locked [type=submit]").disabled,"no second try yet");
      s.answer({error:"Passcode required",status:403}); await later(20); same(s.$("#locked .warning").textContent,"Passcode required"); same([s.$("#locked [type=submit]").disabled,s.$("#locked [type=submit]").textContent],[false,"Join"]);
      s.$("#locked [type=submit]").click(); await later(20); s.answer(s.joined(1)); await later(20); same(s.joins.map(j=>[j.room,j.spectate]),[[id(1),true]]);
    },
    async "a code or a link opens a room without a form submission"(s) {
      const go=s.$("#code-form [type=submit]"), said=()=>s.$("#code-error").textContent, sent=s.calls.length;
      go.click(); check(/Enter a room code/.test(said()),"empty"); check(s.ui.activeElement===s.$("#code"),"focus"); s.type("#code","not a code"); same(said(),""); s.$("#code-watch").click(); check(/not a room code/.test(said()),"invalid"); same(s.calls.length,sent);
      const tries=[["FRIDAY-7","join","FRIDAY-7",false],[id(5),"watch",id(5),true],["https://arcade.botbento.com/blockzero.html#fps="+id(5)+"&map=depot&mode=tdm","join",id(5),false],["https://arcade.botbento.com/blockzero.html#watch="+id(5)+"&map=depot","join",id(5),true]];
      for (const [text,button,roomId,spectate] of tries) {
        s.type("#code",text); (button==="join"?go:s.$("#code-watch")).click(); await later(20); same(s.calls.at(-1),["servers/join",{roomId}],"no automatic invitation");
        s.answer({...s.joined(5),roomId}); await later(20); same([s.joins.at(-1).room,s.joins.at(-1).spectate],[roomId,spectate]); same(s.$("#code").value,""); s.b.show(); await later(260);
      }
    },
    async "copying is confirmed on the button for two seconds"(s) {
      s.b.showMatch(s.joined(5)); for (const [q,label,kind] of [["#copy","Copy invite link","fps"],["#watch","Copy spectate link","watch"]]) {
        const button=s.$(q), width=button.offsetWidth; button.click(); await later(1200); button.click(); await later(1200); same(button.textContent,"Copied ✓","the second click counts"); check(Math.abs(button.offsetWidth-width)<=1,"width");
        same(s.$("#notice").textContent,"Link copied."); check(s.clip.at(-1).includes("#"+kind+"="+id(5)),"link"); await later(1000); same(button.textContent,label);
      }
      s.deny=true; s.$("#copy").click(); await later(20); same(s.$("#copy").textContent,"Copy invite link"); check(s.$("#notice").textContent.includes(id(5)),"the link itself");
      s.deny=false; s.$("#copy").click(); await later(20); const {b}=s; b.destroy(); s.gone=true; await later(2100); same(s.$("#copy").textContent,"Copied ✓","no timer is left");
    },
    async "Escape leaves a dialog, then the browser, and ends a join"(s) {
      const escape=()=>window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",cancelable:true}));
      s.$("#create").focus(); s.$("#create").click(); s.$("#setup [type=submit]").click(); await later(20); check(s.$("#setup [type=submit]").disabled,"creating"); same(s.calls.at(-1)[1]?.maxPlayers,12); const late=s.answer; escape();
      check(!s.$("#setup").open && !s.host.hidden && !s.$("#create").disabled,"dialog first"); same(s.$("#setup [type=submit]").textContent,"Create & join"); late(s.joined(5)); await later(20); same(s.joins,[]);
      s.$("#quick").click(); await later(20); escape(); check(s.host.hidden && !s.stop(),"then the browser"); same(s.log,["back"]);
    },
  };
  async function layout() {
    const s=await open(); s.b.showMatch(s.joined(5)); s.buttons(5)[0].click(); s.$("#code-error").textContent="That is not a room code or an invite link."; s.$("#refresh").click(); await later(1);
    same(s.$("#refresh").textContent,"Refreshing…","the widest label");
    const width=innerWidth, wide=[...s.ui.querySelectorAll("main *")].filter(e=>e.getClientRects().length && (e.getBoundingClientRect().right>width+.5 || e.getBoundingClientRect().left<-.5)).map(e=>e.id||e.className||e.tagName);
    same([s.host.scrollWidth-s.host.clientWidth,document.documentElement.scrollWidth-width,wide],[0,0,[]],"overflow");
    const small=[...s.ui.querySelectorAll("main button")].filter(b=>b.getClientRects().length && b.getBoundingClientRect().height<43.5).map(b=>b.id||b.textContent); same(small,[],"touch targets");
    const cut=[...s.ui.querySelectorAll("main button")].filter(b=>b.scrollWidth>b.clientWidth+1).map(b=>b.id||b.textContent); same(cut,[],"cut labels");
    s.b.destroy();
  }
  addEventListener("message",async({data})=>{
    const out=[];
    const run=async(name,job)=>{try{await job();out.push([name,""]);}catch(e){out.push([name,String(e.stack??e)]);}};
    if (data==="behaviour") for (const [name,job] of Object.entries(scenarios)) await run(name,async()=>{const s=await open();try{await job(s);}finally{if(!s.gone) s.b.destroy();}});
    else await run(data,layout);
    parent.postMessage(out,"*");
  });
  parent.postMessage("ready","*");
`;
const sizes=["1920x1080","1280x720","390x844","320x568","844x390"];
test("browser: sandboxed server browser",{skip:!chrome},async t=>{
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"servers-test",resolveId:name=>name.endsWith("servers-test")?"\0servers-test":null,load:name=>name==="\0servers-test"?entry:null}],
    build:{write:false,lib:{entry:"servers-test",formats:["iife"],name:"ServersTest"}}});
  const scratch=join(homedir(),".cache","botbento-scratch"); mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-servers-"));
  let results;
  try {
    writeFileSync(join(dir,"frame.html"),`<!doctype html><meta charset="utf-8"><body style="margin:0"><main style="position:absolute;inset:0"></main><script>${chunk.code.replaceAll("</script","<\\/script")}</script>`);
    writeFileSync(join(dir,"page.html"),`<!doctype html><meta charset="utf-8"><body><script>
      const jobs=["behaviour",...${JSON.stringify(sizes)}], all=[];
      function next() {
        const job=jobs.shift(); if (!job) {document.body.textContent="RESULTS"+btoa(encodeURIComponent(JSON.stringify(all)))+"END";return;}
        const frame=document.createElement("iframe"), [width,height]=(job==="behaviour"?"1280x720":job).split("x");
        frame.sandbox="allow-scripts"; frame.allow="focus-without-user-activation"; frame.style.cssText="border:0;width:"+width+"px;height:"+height+"px"; frame.src="frame.html";
        onmessage=({data})=>{if (data==="ready") frame.contentWindow.postMessage(job,"*");else {all.push(...data);frame.remove();next();}};
        document.body.append(frame);
      }
      next();</script>`);
    const html=execFileSync(chrome,["--headless","--disable-gpu","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-vulkan",
      "--no-sandbox","--disable-background-networking","--window-size=2000,1200","--disable-features=IsolateSandboxedIframes","--virtual-time-budget=120000","--user-data-dir="+dir,"--dump-dom",pathToFileURL(join(dir,"page.html")).href],
      {env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""},timeout:60000,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:8e6});
    results=JSON.parse(decodeURIComponent(atob(/>RESULTS([\w+/=]+)END</.exec(html)?.[1]??assert.fail("the page did not finish: "+html.slice(-600)))));
  } finally {rmSync(dir,{recursive:true,force:true,maxRetries:3});}
  assert.equal(results.length,8+sizes.length);
  for (const [name,error] of results) await t.test(sizes.includes(name)?"no overflow at "+name:name,()=>assert.equal(error,""));
});
