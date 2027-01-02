// Wave 39C: medals struck in metal, the slashed multi-kill banner and the post-match board,
// over the real match in a real browser on the processor. BZ_WAVE39C_CAPTURE=1 writes the three proofs.
import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {build} from "vite";
import {iconBtn} from "../src/icons.js";
import {COMBAT_MEDALS} from "../src/games/blockzero/medals.js";
import {createKillChain,emblem,medalTier,medalTone} from "../src/games/blockzero/hud.js";

const TIER={headshot:"gold",firstblood:"gold",blade:"thermal",vehicle:"cyan",skydrop:"cyan",squadwipe:"emerald",longshot:"emerald",bloodthirsty:"prestige",merciless:"prestige",unstoppable:"prestige"};
/** Hue in degrees and WCAG luminance of "#rrggbb". */
function look(hex) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255), high=Math.max(r,g,b), span=high-Math.min(r,g,b);
  const hue=(60*(high===r?(g-b)/span:high===g?2+(b-r)/span:4+(r-g)/span)+360)%360;
  const [x,y,z]=[r,g,b].map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
  return {hue,light:.2126*x+.7152*y+.0722*z};
}
const contrast=(a,b)=>{ const [x,y]=[look(a).light,look(b).light].sort((p,q)=>q-p); return (x+.05)/(y+.05); };

test("every medal has a medallion of its own, in the metal of its tier",()=>{
  assert.deepEqual(Object.keys(COMBAT_MEDALS).sort(),Object.keys(TIER).sort());
  const art=new Set();
  for(const id in COMBAT_MEDALS) {
    assert.equal(medalTier(id),TIER[id],id);
    const svg=emblem(id);
    assert.match(svg,/^<svg aria-hidden="true" viewBox="0 0 84 64">.*<\/svg>$/); assert.ok(!/NaN|undefined/.test(svg),id);
    assert.equal(svg.split("<g").length,svg.split("</g>").length,id+" is balanced");
    assert.ok(!svg.includes(COMBAT_MEDALS[id].glyph),id+" still shows its line glyph");
    art.add(svg); assert.ok(contrast(medalTone(id),"#0a0d10")>=4.5,id+" pill "+contrast(medalTone(id),"#0a0d10"));
  }
  assert.equal(art.size,Object.keys(TIER).length,"no two alike");
  const hue=id=>look(medalTone(id)).hue;
  assert.ok(hue("headshot")>40 && hue("headshot")<52,"gold"); assert.ok(hue("blade")>10 && hue("blade")<30,"crimson-orange");
  assert.ok(hue("vehicle")>185 && hue("vehicle")<205,"cyan"); assert.ok(hue("squadwipe")>140 && hue("squadwipe")<165,"emerald");
  for(const id of ["bloodthirsty","merciless","unstoppable"]) assert.equal(medalTone(id),COMBAT_MEDALS[id].tone,"a streak keeps its colour");
  // One that is added later is struck in the same metal around its own glyph.
  COMBAT_MEDALS.later={title:"LATER",tone:"#ffffff",rank:1,glyph:'<path d="M1 1h9"/>'};
  try { assert.ok(emblem("later").includes(COMBAT_MEDALS.later.glyph)); assert.equal(medalTier("later"),"prestige"); } finally { delete COMBAT_MEDALS.later; }
});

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

  const root=document.querySelector(".stage"), $=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)], canvas=$("#world");
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  let reads=0;
  const rect=Element.prototype.getBoundingClientRect, box=n=>rect.call(n);
  Element.prototype.getBoundingClientRect=function(){ reads++; return box(this); };
  const shown=n=>!!n && !n.closest("[hidden]") && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const describe=n=>(n.id||n.className||n.tagName)+" "+["left","top","right","bottom"].map(k=>Math.round(box(n)[k]))+" '"+n.textContent.trim().slice(0,24)+"'";
  const check=(ok,message)=>{ if(!ok) throw Error(innerWidth+"x"+innerHeight+" "+message); };
  const meet=(a,b)=>{ a=box(a); b=box(b); return a.right>b.left+.5 && b.right>a.left+.5 && a.bottom>b.top+.5 && b.bottom>a.top+.5; };
  const clear=(n,m,where)=>check(!meet(n,m),where+": "+describe(n)+" meets "+describe(m));
  const flat=(list,where)=>{ for(const n of [document.documentElement,document.body,root,...list]) check(n.scrollWidth<=n.clientWidth,where+": "+describe(n)+" overflows by "+(n.scrollWidth-n.clientWidth)); };
  // A spring or a sweep is clocked by the page. Land them before anything is measured; the award's ribbon keeps its time.
  const land=()=>{ for(const a of document.getAnimations()) if(!a.effect.target.closest(".honours") && a.effect.getComputedTiming().endTime<1e5) a.finish(); };

  window.begin=async ()=>{
    const world=mapWorld("neonquay"), gl=canvas.getContext("webgl2",{powerPreference:"low-power",preserveDrawingBuffer:true});
    const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    check(device.includes("SwiftShader"),device);
    const settings={graphics:"high",shadows:true,aa:"smaa",bloom:true,fov:85,keys:{},motion:true};
    const renderer=new T.WebGLRenderer({canvas,context:gl}), camera=new T.PerspectiveCamera(60,innerWidth/innerHeight,.05,900);
    const stage={scene:new T.Scene(),camera,renderer,setDraw(){}};
    renderer.setSize(innerWidth,innerHeight,false); renderer.shadowMap.type=T.PCFShadowMap;
    const loadout={primary:"bx14",secondary:"m9",builds:{bx14:{optic:"holo"}}};
    setArtBudget("high");
    const [art,pack]=await Promise.all([loadMapArt("neonquay",world.manifest),prepareAssets(loadout)]);
    const theatre=createTheatre({world,stage,art,pack,lighting,high:true,settings});
    const names=["Viper","Rook","Kestrel","Jett","Atlas","Frost","Echo","Flint","Nova","Sable","Onyx","Mako"];
    const match=createMatch({world,mode:"tdm",roster:names.map((name,id)=>({id,name,bot:id>3,loadout})),seed:39}), me=match.list[0];
    match.step();
    const team=[me,...match.list.filter(p=>p!==me && p.team===me.team)], foes=match.list.filter(p=>p.team!==me.team);
    for(const side of [team,foes]) side.forEach((p,i)=>Object.assign(p,{kills:21-3*i-2*(side===foes),deaths:6+i,assists:3+i%4,score:2640-340*i-210*(side===foes),heads:9-i,best:7-i,shield:0}));
    // A friend leads the table, so the gold row and the player's own can be told apart.
    const lead=n=>Object.assign(team[1],n?{kills:25,deaths:5,score:2980}:{kills:18,deaths:7,score:2300});
    lead(true);
    const x=-17.84,z=2.49,yaw=Math.atan2(x+4.16,z+2.06);
    Object.assign(me,{x,y:0,z,yaw,pitch:.045,hp:82,streak:4}); Object.assign(me.guns[0],{mag:19,reserve:90});
    const place=(q,side,depth,turn)=>{
      const sx=x-Math.sin(yaw)*depth+Math.cos(yaw)*side, sz=z-Math.cos(yaw)*depth-Math.sin(yaw)*side;
      Object.assign(q,{x:sx,z:sz,y:Math.max(0,world.collision.ground(sx,1,sz,.3,2,false)),yaw:yaw+turn});
    };
    place(team[1],-2.6,7.5,.5); place(team[2],3.4,13,-.4); place(foes[0],-1.5,27,2.6); place(foes[1],6,34,3.4);
    theatre.attach(match,me.id); theatre.post.resize(); await theatre.map.details.start?.();
    const input=createInput({element:canvas,settings,initialDevice:"kbm",onDevice:k=>hud.device(k)});
    const hud=createHud(root,{label:input.label,touch:false}), feed=createFeed({theatre,hud,manifest:world.manifest,settings});
    const extra={camera,online:true,ping:28}; match.score=[61,54];
    hud.show(true); hud.device(input.device);
    const tick=(dt=1/60)=>{ extra.device=input.device; feed.update(dt,extra); };
    const draw=()=>{ theatre.capture(); theatre.render(.15,{mode:"play",look:{yaw:me.yaw,pitch:me.pitch}}); theatre.post(); };
    async function size(paint) {
      await frame(); renderer.setSize(innerWidth,innerHeight,false); camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix(); theatre.post.resize();
      input.active(innerWidth<1080?"touch":"kbm",true); $(".bz-touch").hidden=innerWidth>=1080;
      if(paint) for(let i=0;i<3;i++) draw();
      tick(); await frame(); await frame();
    }
    for(let i=0;i<3;i++) draw();
    tick();
    // The numerals' font joins the page once it has come, so ready alone is over too soon on a busy machine.
    for(let i=0;i<600 && ![...document.fonts].some(f=>f.family.includes("Block Zero"));i++) await new Promise(r=>setTimeout(r,25));
    check([...document.fonts].some(f=>f.family.includes("Block Zero")),"the numerals' font"); await document.fonts.ready; await frame(); await frame();

    const medal=$(".medal"), multi=$(".multi"), board=$(".results"), section=$(".results section"), paint=(n,part)=>getComputedStyle(n,part);
    const slain=more=>{ hud.event({type:"kill",id:me.id,target:foes[0].id,weapon:"bx14",zone:"upper",streak:1,...more}); };
    /** Ends whatever is up, and breaks the chain. */
    const rest=()=>{ for(let i=0;i<12;i++) tick(1); match.time+=9; };
    const EARN={headshot:()=>slain({head:true}),firstblood:()=>slain({first:true}),blade:()=>slain({weapon:"melee"}),vehicle:()=>hud.event({type:"explode",kind:"vehicle",owner:me.id}),
      skydrop:()=>{ feed.view.chute=12; slain(); },squadwipe:()=>hud.event({type:"squadWipe",team:me.team}),longshot:()=>slain({far:72}),
      bloodthirsty:()=>slain({streak:5}),merciless:()=>slain({streak:10}),unstoppable:()=>slain({streak:15})};
    const chain=(count,last)=>{ for(let i=1;i<count;i++) slain(); slain(last); tick(.02); };
    const OTHERS=".match,.sweep,.sweep.scan b,.mate,.frag,.net,.ring-strip,.vitals,.arsenal,.talk,.corner button,.bz-touch button,.hudtop button,.radio,.line-banner,.staging,.storm,.supply-toast,.aim i,.prompt>*";
    /** The badge and the banner: on the screen, clear of the aim, of each other and of everything else. */
    function popups(where) {
      land(); const up=[medal,multi].filter(shown);
      for(const n of up) {
        const b=box(n); check(b.left>=0 && b.right<=innerWidth && b.top>=0,where+": off screen "+describe(n));
        check(Math.abs((b.left+b.right)/2-innerWidth/2)>=b.width/2+30 || b.bottom<=innerHeight/2-24 || b.top>=innerHeight/2+24,where+": over the aim "+describe(n));
        for(const m of all(OTHERS).filter(shown)) clear(n,m,where);
      }
      if(up.length===2) clear(medal,multi,where);
      // The radio makes way for them, and not onto the line banner or the squad.
      for(const n of all(".radio").filter(shown)) for(const m of all(OTHERS).filter(m=>m!==n && shown(m) && !m.closest(".aim"))) clear(n,m,where);
      for(const n of up.flatMap(n=>[...n.querySelectorAll("b,small,strong,em")]).filter(shown)) { check(n.scrollWidth<=n.clientWidth+1,where+": cut off "+describe(n)); check(parseFloat(paint(n).fontSize)>=10,where+": too small "+describe(n)); }
      flat([],where); return up.length;
    }
    function battle(on) {
      match.br=on; match.directoryMode=on?"resurgence":"tdm"; match.squadSize=4;
      match.ring=on?{warmup:0,alive:31,squads:9,squadSize:4,phase:3,left:45,active:true,closing:false,hold:20,dropShield:0,capacity:48,radius:80,x:0,z:0}:null;
      tick();
    }
    const game={box,$,all,tick,draw,size,rest,chain,slain,popups,battle,hud,feed,match,extra,lead,land,gl,renderer,settings,frame,
      medals() {
        const out={};
        for(const id in EARN) {
          rest(); EARN[id](); tick(.02); check(shown(medal),id+" is not up"); popups(id);
          const fill=s=>paint(medal.querySelector(s)).fill, small=medal.querySelector("small");
          out[id]={tier:medal.dataset.tier,tone:medal.style.getPropertyValue("--tone"),title:medal.querySelector("b").textContent,detail:small.textContent,
            metal:[...".a .b .c .d .e".split(" ")].map(fill),face:fill(".f"),art:medal.querySelector("svg").outerHTML,prestige:medal.classList.contains("prestige"),
            pill:paint(small).backgroundColor,ink:paint(small).color,wings:paint(medal.querySelector(".w")).display,plate:paint(medal,"::before").clipPath,wide:Math.round(box(medal).width),high:Math.round(box(medal).height)};
          feed.view.chute=null;
        }
        rest(); check(!shown(medal),"the last badge leaves"); return out;
      },
      chains() {
        const out=[];
        for(let n=2;n<=6;n++) {
          rest(); chain(n,{head:n===3}); popups("chain "+n);
          const bar=paint(multi,"::before"), skull=paint(multi.querySelector("i"));
          out.push({tier:multi.dataset.tier,title:multi.querySelector("strong").textContent,xp:multi.lastElementChild.textContent,hot:paint(multi).getPropertyValue("--hot"),
            slashes:parseFloat(bar.width)/parseFloat(bar.fontSize),lean:bar.transform!=="none",frame:paint(multi).clipPath.startsWith("polygon"),skull:skull.color,plate:skull.backgroundImage.includes("gradient")});
        }
        rest(); return out;
      },
      /** Each size in a team match and in a battle with its squad: the widest badges, the chain with a badge, and both with the line down. */
      fight() {
        let seen=0;
        for(const on of [false,true]) {
          battle(on);
          for(const id of ["vehicle","squadwipe","bloodthirsty"]) { rest(); EARN[id](); tick(.02); seen+=popups((on?"battle ":"team ")+id); }
          for(const n of [2,6]) { rest(); chain(n,{head:true}); seen+=popups((on?"battle":"team")+" chain "+n); if(!on) check(Math.abs(box(medal).left+box(medal).right-innerWidth)<4,"the badge is centred "+describe(medal)); }
          rest(); chain(2,{weapon:"melee"}); check(shown($(".radio")),"the radio calls a blade kill"); seen+=popups((on?"battle":"team")+" with the radio");
          extra.lost=true; tick(.02); seen+=popups((on?"battle":"team")+" with the line down"); extra.lost=false; rest();
        }
        // Out in the gas, where the storm's warning has a line of its own.
        battle(true); match.ring.radius=8; rest(); check(shown($(".storm")),"the storm is up");
        for(const n of [2,6]) { rest(); chain(n,{head:true}); check(shown($(".storm")),"the storm stays"); seen+=popups("gas chain "+n); }
        rest(); battle(false); rest(); return seen;
      },
      /** The end of a match as live.js tells it: the awards, the result, then the board. */
      end(kind,{medals=true,award=null,next=6}={}) {
        rest(); hud.clearBanners(); extra.end=null;
        if(medals) { for(const id of ["headshot","headshot","headshot","firstblood","blade","vehicle","longshot","bloodthirsty","squadwipe"]) { if(id==="vehicle") slain({weapon:"vehicle"}); else EARN[id](); } hud.event({type:"medal",name:"HEADSHOT"}); }
        if(award) hud.event(award);
        const winner=kind==="draw"?-1:kind==="victory"?me.team:1-me.team; match.score=kind==="draw"?[70,70]:winner===0?[75,61]:[61,75];
        hud.event({type:"end",winner});
        extra.end={winner,xp:3610,next,progress:.72,editable:true,maxPlayers:12,unlocked:[],plan:{map:"verdantnexus",mode:"tdm",difficulty:"standard",swap:false}};
        tick(.25); tick(.25); check(board.dataset.result===kind,"result "+board.dataset.result);
      },
      again() { hud.round(); hud.show(false); extra.end=null; match.score=[61,54]; hud.show(true); hud.device(input.device); tick(.25); check(!shown(board),"the next match starts clean"); },
      /** The whole board at once: nothing meets, nothing is cut, and the host's buttons stand free. */
      layout(where) {
        land(); board.scrollTop=0;
        const head=all(".results h2,.results header p,.results header>svg,.results .ribbon").filter(shown), cells=all(".tally>div").filter(shown), chips=all(".tally li").filter(shown), rows=all(".results .row").filter(shown);
        const card=all(".next-card canvas,.next-card strong,.next-card em,.next-side span").filter(shown), ends=all(".results footer>button").filter(shown), tools=all(".hudtop button").filter(shown);
        check(head.length>=3 && cells.length===4 && rows.length===13 && card.length===4 && ends.length===2,where+": parts "+[head,cells,rows,card,ends].map(l=>l.length));
        check(shown($("#pause")) && (innerWidth<=530 || shown($("#report-issue"))),where+": the host's buttons");
        flat([section,...all(".results header,.tally,.results footer,.next-card")],where); check(board.scrollWidth<=board.clientWidth,where+": the board scrolls sideways");
        const s=box(section);
        for(const n of [...head,...cells,...chips,...rows,...card,...ends]) { const b=box(n); check(b.left>=s.left-.5 && b.right<=s.right+.5,where+": leaves the panel "+describe(n)); }
        for(const list of [[...head,...cells,...chips,...rows],[...card],[...ends,$(".next-card")]]) list.forEach((n,i)=>list.slice(i+1).forEach(m=>clear(n,m,where)));
        for(const t of tools) { for(const n of [...head,...cells,...chips,...rows,...card,...ends]) clear(t,n,where+" host"); const b=box(t); check(t.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),where+": covered "+describe(t)); }
        for(const n of all(".results h2,.results header p,.tally small,.tally b,.tally i,.tally span,.next-card strong,.next-card em,.ribbon b,.ribbon span,.results footer>button").filter(shown)) {
          check(n.scrollWidth<=n.clientWidth+1 || paint(n).display==="inline" || paint(n).clipPath.startsWith("inset"),where+": cut off "+describe(n)); check(parseFloat(paint(n).fontSize)>=9,where+": too small "+describe(n)+paint(n).fontSize);
        }
        check(box(ends[0]).bottom<=innerHeight+.5,where+": the way out is on the screen");
        return {high:Math.round(s.height),hidden:Math.max(0,board.scrollHeight-board.clientHeight)};
      },
      looks() {
        const mvp=all(".row.mvp"), mine=all(".row.mine"), crown=paint(mvp[0].firstElementChild,"::before"), h2=$(".results h2"), card=$(".next-card canvas");
        return {title:h2.textContent,win:paint(board).getPropertyValue("--win"),won:paint(board).getPropertyValue("--won"),clip:paint(h2).webkitBackgroundClip,slash:paint(h2,"::before").backgroundImage.includes("gradient"),
          section:paint(section).backgroundImage,mvp:mvp.map(n=>n.firstElementChild.textContent),mine:mine.map(n=>n.firstElementChild.textContent),gold:paint(mvp[0]).backgroundImage,own:paint(mine[0]).backgroundImage,plain:paint(all(".results .row:not(.head,.mvp,.mine)")[0]).backgroundImage,
          crown:crown.content+crown.backgroundImage.includes("svg"),cells:all(".tally>div").map(n=>[n.querySelector("small").textContent,n.querySelector("b").textContent,paint(n).getPropertyValue("--tone"),paint(n,"::before").maskImage.slice(0,15)]),ratio:$(".tally i").textContent,
          chips:all(".tally li").map(n=>[n.dataset.tier,n.textContent,paint(n.querySelector(".a")).fill]),brackets:paint(card).backgroundImage.split("gradient").length-1,picture:Math.abs(card.width/card.height-card.clientWidth/card.clientHeight),
          bar:$(".next-time u").style.transform,segments:paint($(".next-time"),"::after").backgroundImage,score:$(".results header p").textContent.replace(/\\s+/g," ")};
      },
      /** What a run of frames on which nothing is decided asks of the page. */
      async steady(frames,each) {
        land(); for(let i=0;i<30;i++) { each?.(); tick(.0005); await frame(); } land(); await frame(); await frame();
        const from=reads, calls=[renderer.info.render.frame,renderer.info.render.calls];
        const before=await window.layouts(); for(let i=0;i<frames;i++) { each?.(); tick(.0005); await frame(); }
        const after=await window.layouts(); return {layouts:after-before,reads:reads-from,draws:Number(calls+""!==[renderer.info.render.frame,renderer.info.render.calls]+"")};
      },
      moving:()=>document.getAnimations().filter(a=>a.effect.target.closest(".medal,.multi,.results")).map(a=>(a.animationName??"script")+" "+a.effect.target.className+(a.effect.pseudoElement??""))
    };
    window.game=game;
  };
`;

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const gallery=new URL("../docs/performance/blockzero-wave39c/",import.meta.url);
const capture=process.env.BZ_WAVE39C_CAPTURE==="1";
const bundle=()=>build({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"39c"'},
  plugins:[{name:"board39",resolveId:id=>id==="board39"?"\0board39":null,load:id=>id==="\0board39"?entry:null}],
  build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"board39",output:{entryFileNames:"board.js"}}}});

async function browser(t,errors) {
  const {output}=await bundle(), files=new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
  const css=["style","play"].map(name=>readFileSync("src/"+name+".css","utf8")).join("\n");
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="icon" href="data:,"><style>${css}</style><body class="game"><main class="stage" data-mode="play" data-live="match">
    <canvas id="world"></canvas><div class="hudtop"><div class="tools">${iconBtn("flag","Report issue","report-issue")}${iconBtn("pause","Pause","pause")}</div></div>
    </main><script type="module" src="/board.js"></script>`;
  const server=createServer((req,res)=>{
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/") return res.writeHead(200,{"content-type":"text/html"}).end(html);
    if(files.has(path)) return res.writeHead(200,{"content-type":"text/javascript"}).end(files.get(path));
    if(path.startsWith("/blockzero/") && existsSync("public"+path)) return res.end(readFileSync("public"+path));
    res.writeHead(404).end();
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const scratch=join(homedir(),".cache","botbento-scratch"); mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-39c-"));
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
    // The page asks for the engine's own count of layouts from inside a run of frames.
    if(m.method==="Runtime.bindingCalled") send("Performance.getMetrics").then(({metrics})=>send("Runtime.evaluate",{expression:`window.counted(${metrics.find(n=>n.name==="LayoutCount").value})`}));
    if(job) { pending.delete(m.id); m.error?job.reject(Error(m.error.message)):job.resolve(m.result); }
  };
  function send(method,params={}) { const job=Promise.withResolvers(); pending.set(++id,job); socket.send(JSON.stringify({id,method,params})); return job.promise; }
  for(const domain of ["Runtime","Network","Log","Performance"]) await send(domain+".enable");
  await send("Runtime.addBinding",{name:"askLayouts"});
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if(exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  const size=async (width,height)=>{ const mobile=width<1080; await send("Emulation.setDeviceMetricsOverride",{width,height,mobile,deviceScaleFactor:1}); await send("Emulation.setTouchEmulationEnabled",{enabled:mobile}); };
  const calm=on=>send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:on?"reduce":"no-preference"}]});
  async function open(width,height) {
    await size(width,height); await calm(false);
    const url="http://127.0.0.1:"+server.address().port+"/";
    await send("Page.navigate",{url});
    for(let i=0;i<300;i++) { await delay(50); if(await run(`location.href===${JSON.stringify(url)} && !!window.begin`).catch(()=>false)) break; }
    await run(`window.layouts=()=>new Promise(r=>{window.counted=r; askLayouts("");}); begin()`);
  }
  async function shoot(name) {
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
    mkdirSync(gallery,{recursive:true}); writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
  }
  return {run,size,open,shoot,calm};
}

const proofs=["medals-multikill-desktop-1920","scoreboard-victory-mvp-1920","scoreboard-mobile-390"];
const RANKUP='{type:"rankup",rank:14,xp:3610}', UNLOCK='{type:"unlock",achievement:"rifle"}';
test("SwiftShader: medals, multi-kills and the board over the live match",{skip:!chrome,timeout:300000},async t=>{
  const errors=[], {open,size,run,shoot,calm}=await browser(t,errors);
  await open(1920,1080);

  await t.test("each medal shows its emblem, its metal and what it paid",async()=>{
    const seen=await run("game.medals()");
    for(const [id,tier] of Object.entries(TIER)) {
      const m=seen[id], medal=COMBAT_MEDALS[id];
      assert.deepEqual([m.tier,m.tone,m.title,m.detail],[tier,medalTone(id),medal.title,medal.xp?"+"+medal.xp+" XP":medal.note]);
      assert.equal(new Set(m.metal).size,5,id+" has five lit facets"); assert.ok(m.plate.startsWith("polygon")); assert.notEqual(m.wings,"none");
      // A solid pill with dark ink for what was paid; a streak that pays nothing keeps its colour on a dark one.
      assert.equal(m.ink==="rgb(10, 13, 16)",!!medal.xp,id+" pill "+m.ink); assert.equal(m.prestige,!!medal.prestige);
      assert.ok(m.high>=80 && m.high<=100 && m.wide<460,id+" "+m.wide+"x"+m.high);
    }
    const ramps=Object.fromEntries(Object.entries(TIER).map(([id,tier])=>[tier,seen[id].metal[2]+seen[id].face]));
    assert.equal(new Set(Object.values(ramps)).size,5,"every tier its own metal and enamel"); assert.equal(new Set(Object.values(seen).map(m=>m.art)).size,10);
    assert.equal(seen.headshot.metal[2],seen.firstblood.metal[2]); assert.equal(seen.vehicle.metal[2],seen.skydrop.metal[2]); assert.equal(seen.squadwipe.metal[2],seen.longshot.metal[2]);
  });
  await t.test("the chain climbs from amber over crimson to gold, a slash for every kill",async()=>{
    const seen=await run("game.chains()"), names=createKillChain(); names.kill(0);
    seen.forEach((m,i)=>{
      const {title,xp}=names.kill(1);
      assert.deepEqual([m.tier,m.title,m.xp,m.lean,m.frame,m.plate],[String(i+2),title,"+"+xp+" XP",true,true,true]);
      assert.equal(Math.round((m.slashes+.38)/.74),i+2,"slashes "+m.slashes); assert.ok(contrast(m.hot,"#120a06")>=4.5,title+" skull "+contrast(m.hot,"#120a06")); assert.equal(m.skull,"rgb(18, 10, 6)");
    });
    const hues=seen.map(m=>look(m.hot).hue);
    assert.ok(hues[0]>32 && hues[0]<45,"amber"); assert.ok(hues[1]<hues[0] && hues[2]<hues[1]); assert.ok(hues[3]>340,"crimson"); assert.ok(hues[4]>40 && hues[4]<50,"gold");
    assert.equal(new Set(seen.map(m=>m.hot)).size,5);
  });
  await t.test("nothing of it asks for a layout, a bounds read or a draw once it has landed",async()=>{
    await run("game.rest()"); assert.deepEqual(await run("game.steady(120)"),{layouts:0,reads:0,draws:0},"the fight");
    await run("game.chain(4,{head:true})"); assert.deepEqual(await run("game.steady(60)"),{layouts:0,reads:0,draws:0},"a badge and a banner up");
    await run(`game.end("victory")`);
    assert.deepEqual(await run("game.steady(120,()=>{game.extra.end.progress-=.0008;})"),{layouts:0,reads:0,draws:0},"the board, its bar running"); assert.notEqual(await run("game.looks().bar"),"scaleX(0.72)","the bar ran");
    await run("game.again()");
  });
  await t.test("victory, defeat and draw each have their light; gold is the MVP's and ice the player's own",async()=>{
    const seen={};
    for(const kind of ["victory","defeat","draw"]) { await run(`game.end("${kind}")`); seen[kind]=await run("game.looks()"); await run("game.again()"); }
    const {victory:v,defeat:d,draw:w}=seen, hue=c=>look(c).hue;
    assert.deepEqual([v.title,d.title,w.title],["Victory","Defeat","Draw"]);
    assert.ok(hue(v.win)>140 && hue(v.win)<170 && hue(v.won)>40 && hue(v.won)<50,"emerald and gold"); assert.ok((hue(d.win)>340 || hue(d.win)<10) && hue(d.won)>200 && hue(d.won)<225,"crimson and slate"); assert.ok(hue(w.win)>185 && hue(w.win)<205,"cyan");
    assert.equal(new Set([v,d,w].map(s=>s.section)).size,3);
    for(const s of [v,d,w]) {
      assert.equal(s.clip,"text"); assert.ok(s.slash); assert.deepEqual([s.mvp,s.mine],[["▲ "+s.mvp[0].slice(2)],["★ Viper"]]); assert.ok(s.crown.includes("MVP") && s.crown.endsWith("true"));
      assert.equal(new Set([s.gold,s.own,s.plain]).size,3,"three kinds of row");
      assert.deepEqual(s.cells.map(c=>c.slice(0,2)),[["K / D","3.50"],["Headshots","9"],["Best streak","7"],["Medals","9"]]); assert.equal(s.ratio,"21 / 6");
      assert.equal(new Set(s.cells.map(c=>c[2])).size,4,"an accent for each card"); assert.ok(s.cells.every(c=>c[3].startsWith('url("data:image')),"an icon for each card "+s.cells);
      assert.deepEqual(s.chips.map(c=>c.slice(0,2)),[["emerald","SQUAD WIPE"],["prestige","BLOODTHIRSTY"],["gold","FIRST BLOOD"],["thermal","THERMAL BLADE"],["cyan","VEHICLE TAKEDOWN"],["emerald","LONGSHOT"],["gold","HEADSHOT×3"]]);
      assert.ok(new Set(s.chips.map(c=>c[2])).size>=4,"the same metals as in the fight");
      assert.ok(s.brackets>=8,"corner brackets "+s.brackets); assert.ok(s.picture<.05,"the drawing keeps its shape"); assert.match(s.segments,/12\.5%/);
    }
    assert.equal(v.score,"Team Deathmatch · Alpha 75 : 61 Bravo · +3610 XP");
  });
  await t.test("with less motion everything is simply there",async()=>{
    for(const kind of ["system","setting"]) {
      await calm(kind==="system"); await run(`game.settings.motion=${kind==="system"}; game.tick(); game.rest(); game.land(); game.chain(3,{head:true})`); assert.deepEqual(await run("game.moving()"),[],kind+" fight");
      await run(`game.end("victory",{award:${RANKUP}})`); assert.deepEqual(await run("game.moving()"),[],kind+" board"); await run("game.again()");
    }
    await calm(false); await run("game.settings.motion=true; game.tick(); game.rest(); game.chain(3,{head:true})"); assert.ok((await run("game.moving()")).length>=6,"and moves for everybody else"); await run("game.rest()");
  });
  if(capture) {
    await run(`game.size(true)`); await run(`game.rest(); game.chain(5,{head:true}); game.land(); game.tick(.02)`); await shoot(proofs[0]);
    await run(`game.end("victory",{award:${RANKUP}}); game.land()`); await delay(1050); await shoot(proofs[1]); await run("game.again()");
  }

  for(const [width,height] of [[1920,1080],[1280,720],[390,844],[375,667],[320,568],[844,390]]) await t.test(width+"×"+height+": no overlap, nothing cut off, no sideways scroll",async t=>{
    await size(width,height); await run(`game.size(${capture && width===390})`);
    assert.equal(await run("game.fight()"),26,"every badge and every chain was up");
    for(const [kind,award] of [["victory",RANKUP],["defeat","null"],["draw",UNLOCK]]) {
      if(capture && width===390 && kind==="victory") { await run(`game.lead(false); game.end("victory",{award:${RANKUP}}); game.land()`); await delay(1050); await shoot(proofs[2]); await run("game.again(); game.lead(true)"); }
      await run(`game.end("${kind}",{award:${award}})`); const room=await run(`game.layout("${kind}")`);
      t.diagnostic(kind+" "+JSON.stringify(room)); if(width>=1280) assert.equal(room.hidden,0,"the whole board on one screen");
      await run("game.again()");
    }
    assert.equal(await run("game.gl.getError()"),0); assert.deepEqual(errors,[]);
  });
  assert.deepEqual(errors,[]);
});

test("three WebP proofs ship at their native sizes",()=>{
  for(const name of proofs) {
    const file=readFileSync(new URL(name+".webp",gallery)), kind=file.toString("latin1",12,16);
    assert.equal(file.toString("latin1",8,12),"WEBP"); assert.ok(file.length>20000,name);
    assert.deepEqual(kind==="VP8 "?[file.readUInt16LE(26)&16383,file.readUInt16LE(28)&16383]:kind==="VP8X"?[file.readUIntLE(24,3)+1,file.readUIntLE(27,3)+1]:null,name===proofs[2]?[390,844]:[1920,1080],name);
  }
});
