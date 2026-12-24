import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { PerspectiveCamera, Scene } from "three";
import { createInput, bindings } from "../src/games/blockzero/input.js";
import { cleanSettings, resetSettings } from "../src/games/blockzero/profile.js";
import { createMatch } from "../src/games/blockzero/sim.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createPings, createFeed, projectPing } from "../src/games/blockzero/feed.js";
import { createKillChain } from "../src/games/blockzero/hud.js";
import { pingRelay, CHAT } from "../src/games/blockzero/comms.js";
import { livePresentation } from "../src/games/blockzero/index.js";
import { createEffects } from "../src/games/blockzero/effects.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { FpsRoom } from "../worker/fps-room.js";
import * as wire from "../worker/fps-protocol.js";

const world = mapWorld("neorebirth");
function fixture(options={}) {
  const roster = [0,0,1].map((team,i)=>({id:i+1,team,name:"Player "+i,bot:false,loadout:{primary:"bx14"}}));
  const match = createMatch({world,roster,...options});
  match.drain();
  for (const p of match.list) p.shield=0;
  return match;
}

test("Z, remapping, reset and middle click each issue one ping without shooting",t=>{
  const win=new EventTarget(), doc=Object.assign(new EventTarget(),{defaultView:win});
  const element=Object.assign(new EventTarget(),{ownerDocument:doc});
  let n=0;
  element.addEventListener("squadping",()=>n++);
  const input=createInput({element});
  t.after(()=>input.dispose());
  const key=code=>{
    for (const [type,repeat] of [["keydown",false],["keydown",true],["keyup",false]])
      win.dispatchEvent(Object.assign(new Event(type),{code,repeat}));
  };
  assert.equal(bindings.ping,"KeyZ");
  key("KeyZ");
  assert.equal(n,1);
  const custom=cleanSettings({keys:{ping:"KeyP"}});
  input.configure(custom);
  key("KeyZ"); assert.equal(n,1);
  key("KeyP"); assert.equal(n,2);
  input.configure(resetSettings(custom,true));
  key("KeyZ"); assert.equal(n,3);
  const middle=Object.assign(new Event("mousedown",{cancelable:true}),{button:1});
  element.dispatchEvent(middle);
  assert.ok(middle.defaultPrevented);
  assert.equal(n,4);
  assert.equal(input.sample(.01).buttons,0);
  win.dispatchEvent(Object.assign(new Event("mouseup"),{button:1}));
  input.configure({keys:{melee:"Mouse1"}});
  element.dispatchEvent(middle);
  assert.equal(n,4,"explicit bindings override the secondary shortcut");
  assert.equal(input.sample(.01).buttons,128);
});

test("real aim ray hits ground, a blocking vehicle and an exposed enemy, with one static mark per operator",()=>{
  const m=fixture(), [p,mate,enemy]=m.list, cues=[];
  let now=0;
  const system=createPings(m,p.id,null,kind=>cues.push(kind),()=>now);
  const tap=()=>{now+=500;system.tap();return system.list()[0];};
  Object.assign(p,{x:-3,y:0,z:51,yaw:0,pitch:-1});
  const ground=tap();
  assert.equal(ground.kind,"move");
  assert.ok(Math.abs(ground.y)<.2);
  assert.equal(tap(),undefined,"aim back at the mark to dismiss it");
  Object.assign(p,{x:0,y:50,z:0,pitch:0});
  Object.assign(enemy,{x:0,y:50,z:-15});
  Object.assign(mate,{x:0,y:50,z:-3});
  Object.assign(m.vehicles[0],{x:0,y:50,z:-9,yaw:0});
  assert.equal(tap().kind,"vehicle","hull occludes the enemy and friendly does not trigger danger");
  m.vehicles[0].hp=0;
  const spotted=tap();
  assert.equal(spotted.kind,"danger");
  assert.equal(system.list().length,1);
  const z=spotted.z;
  enemy.z=-60; p.z=-5;
  assert.equal(system.list()[0].distance,10);
  assert.equal(spotted.z,z,"no live tracking through walls");
  assert.deepEqual(cues,["move","vehicle","danger"]);
  m.time=11.5;
  assert.equal(system.list()[0].alpha,.5);
  m.time=12;
  assert.deepEqual(system.list(),[]);
  p.alive=false;
  assert.equal(tap(),undefined);
});

test("350 ms double tap takes precedence over clearing, even after aiming elsewhere",()=>{
  const m=fixture(), p=m.list[0];
  Object.assign(p,{x:0,y:60,z:0,pitch:0,yaw:0});
  let now=0;
  const system=createPings(m,p.id,null,null,()=>now);
  const tap=ms=>{now+=ms;system.tap();return system.list()[0]?.kind;};
  assert.equal(tap(0),"move");
  assert.equal(tap(350),"danger");
  assert.equal(tap(351),undefined);
  p.yaw=1;
  assert.equal(tap(500),"move");
  p.yaw=-1;
  assert.equal(tap(85),"danger");
  assert.equal(system.list().length,1);
});

test("camera projection preserves bearing behind the eye and clamps every edge at both QA sizes",()=>{
  for (const [w,h] of [[1920,1080],[390,844]]) {
    const camera=new PerspectiveCamera(65,w/h,.01,500);
    const point=(x,y,z)=>projectPing({x,y,z},camera,w,h);
    assert.deepEqual(point(0,0,-10),{x:w/2,y:h/2,angle:0,edge:false});
    for (const [x,y,z] of [[100,0,-1],[-100,0,-1],[0,90,-1],[0,-90,-1],[0,0,5],[1,0,0],[-3,4,5]]) {
      const q=point(x,y,z);
      assert.ok(q.edge && Number.isFinite(q.angle));
      assert.ok(q.x>=77 && q.x<=w-77 && q.y>=80 && q.y<=h-80);
      if (w===390) assert.ok(q.y<=h*.6,"edge marker obscured by mobile loadout");
      if (x) assert.equal(Math.sign(q.x-w/2),Math.sign(x));
      if (y) assert.equal(Math.sign(q.y-h/2),-Math.sign(y));
    }
    camera.rotation.y=Math.PI; camera.updateMatrixWorld();
    assert.equal(point(0,0,8).edge,false);
  }
});

test("team chat round trip uses the room's sender, never echoes, and ignores malformed or hostile calls",()=>{
  const m=fixture(), [p,mate,enemy]=m.list;
  const clients=m.list.map(q=>({player:{id:q.id,team:q.team+1,name:q.name},joined:true}));
  const received=[],sent=[];
  let listener,unsubscribed=false;
  const link={
    subscribeComms(fn){listener=fn;return ()=>{unsubscribed=true;};},
    sendChat(text,channel){sent.push(wire.decodePacket(wire.encodePacket({type:wire.MSG_C2S_CHAT,text,channel})));return true;}
  };
  const relay=pingRelay(link,m,p.id,(...args)=>received.push(args));
  const room={clients,send(client,packet){
    assert.notEqual(client,clients[2],"other team received a ping");
    if (client===clients[0]) listener.onChat(wire.decodePacket(packet));
  }};
  assert.ok(relay.send({owner:enemy.id,kind:"danger",x:1.23,y:4.16,z:-5.33,until:99}));
  assert.equal(sent[0].channel,CHAT.TEAM);
  for (const client of clients.slice(0,2)) FpsRoom.prototype.chat.call(room,client,sent[0],500);
  assert.deepEqual(received,[[mate.id,{kind:"danger",x:1.2,y:4.2,z:-5.3}]]);
  const inject=(text,senderId=mate.id,channel=CHAT.TEAM)=>listener.onChat({text,senderId,channel});
  for (const text of ["BZ1/move/1/2/3/4","BZ1/vehicle/5121/0/0","BZ1/<img>/1/1/1","BZ1/move/NaN/0/0","BZ1/clear/1","Push",null]) inject(text);
  inject(sent[0].text,mate.id,CHAT.ALL);
  inject(sent[0].text,enemy.id);
  inject(sent[0].text,99);
  assert.equal(received.length,1);
  assert.equal(relay.send({kind:"danger",x:Infinity,y:0,z:0}),false);
  assert.equal(sent.length,1);
  relay.send(null); inject(sent[1].text);
  assert.deepEqual(received[1],[mate.id,null]);
  relay.dispose(); assert.ok(unsubscribed);
  assert.equal(pingRelay(link,fixture({mode:"ffa"}),p.id,assert.fail),undefined);
  assert.equal(pingRelay(link,fixture({mode:"resurgence",squadSize:1}),p.id,assert.fail),undefined);
});

test("pings during connection setup stay visible locally and never leak to another round",async()=>{
  const m=fixture(), p=m.list[0], sent=[];
  let listening=0;
  const link={
    subscribeComms(){listening++;return ()=>listening--;},
    sendChat(text,channel){sent.push([text,channel]);}
  };
  const first=createPings(m,p.id,link);
  first.tap();
  assert.equal(first.list().length,1);
  await first.ready;
  assert.equal(listening,1);
  assert.equal(sent.length,1);
  assert.equal(sent[0][1],CHAT.TEAM);
  first.dispose();
  assert.equal(listening,0);
  const cancelled=createPings(m,p.id,link);
  cancelled.tap();
  cancelled.dispose();
  await cancelled.ready;
  assert.equal(sent.length,1);
  assert.equal(listening,0);
  assert.deepEqual(cancelled.list(),[]);
});

test("HUD, radar and light pins share both operators' marks until replacement, clear and expiry",async t=>{
  const m=fixture(), [p,mate]=m.list;
  let listener;
  const link={subscribeComms(fn){listener=fn;return ()=>{};},sendChat(){}};
  const system=createPings(m,p.id,link);
  await system.ready;
  const incoming=text=>listener.onChat({senderId:mate.id,channel:CHAT.TEAM,text});
  system.tap();
  incoming("BZ1/move/10/0/30");incoming("BZ1/vehicle/50/20/70");
  const fx=createEffects({scene:new Scene(),rig:lightRig(),collision:world.collision});
  const theatre={match:m,viewer:p.id,actors:new Map(),hands:{},ear:p,project:()=>false,fx,activePings:system.list()};
  const hud={el:{clientWidth:390,clientHeight:844},update(){}};
  const feed=createFeed({theatre,hud,manifest:world.manifest,settings:{}});
  t.after(()=>{feed.dispose();system.dispose();fx.dispose();});
  feed.update(.1,{camera:new PerspectiveCamera()});
  assert.equal(feed.view.pings,feed.view.radar.pings);
  assert.deepEqual(feed.view.pings.map(q=>q.owner),[p.id,mate.id]);
  const pin=feed.view.pings[1];
  assert.equal(pin.x,5);
  assert.ok(Number.isFinite(pin.screen.x));
  fx.pins(theatre.activePings);fx.update(.01);
  const beam=fx.group.getObjectByName("Trails");
  assert.ok(beam);
  assert.equal(beam.geometry.attributes.aA.getX(1),pin.x);
  assert.ok(beam.geometry.attributes.aB.getY(1)>pin.y);
  incoming("BZ1/clear");
  assert.equal(system.list().length,1);
  m.time=12;system.list();
  assert.equal(feed.view.pings.length,0);
});

test("rapid kills escalate to the display cap, reset on death and break after 4.5 seconds",()=>{
  const chain=createKillChain();
  assert.equal(chain.kill(0),null);
  const titles=["DOUBLE KILL","TRIPLE KILL","QUAD FEED","FURY KILL","UNSTOPPABLE","UNSTOPPABLE"];
  titles.forEach((title,i)=>assert.deepEqual(chain.kill(4.5+i),{count:Math.min(6,i+2),title,xp:Math.min(250,(i+1)*50)}));
  assert.equal(chain.kill(14.001),null);
  assert.equal(chain.kill(15).title,titles[0]);
  chain.reset();
  assert.equal(chain.kill(15.1),null);
});

for (const mode of ["tdm","ffa","resurgence"]) {
  test(mode+" winning shot slows just the theatre for 1.6 seconds, then releases the board",()=>{
    const match=fixture({mode,goal:1,squadSize:2}), [p,,enemy]=match.list;
    let now=500, draw;
    const base={match,viewer:p.id,fx:{pins(){}},attach(){},react(){return [];},render(dt,options){draw={dt,options};}};
    const theatre=livePresentation(base,()=>null,null,()=>now);
    theatre.attach(match,p.id);
    const shooter=mode==="ffa"?enemy:p, victim=mode==="ffa"?p:enemy;
    match.hurt(victim,shooter,150,"bx14");
    match.step();
    assert.ok(match.finished);
    const events=match.drain(), before=[match.time,match.tick,...match.score];
    theatre.react(events);
    assert.equal(theatre.finish.victory,shooter===p);
    assert.equal(theatre.finish.victim,victim.name);
    now+=50;
    theatre.render(.043,{mode:"play"});
    assert.ok(Math.abs(draw.dt-.05*.22)<1e-8);
    assert.equal(draw.options.watched,shooter);
    now=2099;
    theatre.render(.01,{});
    assert.ok(theatre.finish.progress<1);
    now=2100;
    theatre.render(.01,{});
    assert.equal(theatre.finish,null);
    assert.equal(draw.dt,.01);
    assert.equal(draw.options.watched,undefined);
    assert.deepEqual([match.time,match.tick,...match.score],before);
    theatre.attach(match,p.id); assert.equal(theatre.finish,null);
  });
}

test("an online winning event can lead the final snapshot without modifying the room score or rotation",()=>{
  const match=fixture({online:true,passive:true,mode:"tdm"}), [me,,foe]=match.list;
  const rotation={leader:foe.id,mode:"ffa",map:"testsite"};
  const session={link:{rotation}};
  const view=livePresentation({match,viewer:me.id,react(){},fx:{pins(){}},render(){}},()=>session,null,()=>0);
  match.score[foe.team]=match.goal-1;
  const kill={type:"kill",id:foe.id,target:me.id,weapon:"bx14"};
  const end={type:"end",winner:foe.team};
  view.react([kill]);
  match.time+=.3;
  view.react([end]);
  assert.ok(!view.finish,"stale kill");
  view.react([kill]);
  match.time+=.04;
  view.react([end]);
  assert.equal(view.finish.victory,false);
  session.link.rotation.map="neorebirth";
  view.render(.016,{});
  assert.equal(match.score[foe.team],match.goal-1);
  assert.deepEqual(session.link.rotation,{leader:foe.id,mode:"ffa",map:"neorebirth"});
});

test("time limits, self damage, draws and hardpoint wins go straight to results",()=>{
  for (const mode of ["tdm","ffa","resurgence","hardpoint"]) {
    const match=fixture({mode,squadSize:2}), [p,,enemy]=match.list;
    const view=livePresentation({match,viewer:p.id,react(){}},()=>null);
    if (mode==="hardpoint") match.score[p.team]=match.goal;
    const e={type:"kill",id:p.id,target:enemy.id,weapon:"bx14",self:mode==="resurgence"};
    view.react([e,{type:"end",winner:p.team}]);
    assert.ok(!view.finish);
    view.react([e,{type:"end",winner:-1}]);
    assert.ok(!view.finish);
  }
});

const packed=new URL("../dist/offline/blockzero.html",import.meta.url);
// As in blockzero-systems, point BZ_PLAYWRIGHT at a local Playwright ESM
// installation. Run after npm run build to exercise the exported artifact.
test("packed game inflates in CPU Chromium, opens both lobbies and hands the finish to rotation",
  {skip:!process.env.BZ_PLAYWRIGHT || !existsSync(packed),timeout:180000},async t=>{
  assert.match(readFileSync(packed,"utf8"),/new DecompressionStream\("gzip"\)/);
  const {chromium}=await import(process.env.BZ_PLAYWRIGHT);
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN,
    env:{...process.env,LIBGL_ALWAYS_SOFTWARE:"1"},
    args:["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
      "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox"]});
  t.after(()=>browser.close());
  for (const [width,height] of [[390,844],[1920,1080]]) {
    const mobile=width===390,errors=[];
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile});
    page.setDefaultTimeout(60000);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if (m.type()==="error") errors.push(m.text());});
    await page.addInitScript(()=>{
      const Inflate=window.DecompressionStream;
      window.DecompressionStream=class extends Inflate {
        constructor(type) { super(type); window.compression=type; }
      };
    });
    await page.goto(packed.href);
    await page.click("#full-game");
    await page.waitForSelector('.stage[data-live=lobby] [data-do=play]');
    const info=await page.evaluate(()=>{
      const b=document.querySelector(".stage").blockzero,gl=b.theatre.renderer.getContext();
      return [window.compression,b.state,gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)];
    });
    assert.deepEqual(info.slice(0,2),["gzip","lobby"]);
    assert.match(info[2],/SwiftShader/);
    const click=id=>page.click('[data-do="'+id+'"]');
    assert.equal(await page.locator('[data-do="connect:nav"]').count(),0);
    await click(mobile?"queue:online":"account");
    const online=page.locator(".account-actions a");
    assert.equal(await online.getAttribute("href"),"https://arcade.botbento.com/blockzero.html");
    assert.equal(await online.getAttribute("rel"),"noopener noreferrer");
    assert.equal(await page.locator('[data-do="connect"]').count(),0);
    await click("page:settings"); await click("group:Controls & shortcuts");
    const binding=page.locator('[data-do="bind:ping"] kbd');
    await click("bind:ping"); await page.keyboard.press("p");
    assert.equal(await binding.innerText(),"P");
    await click("reset:controls");
    assert.equal(await binding.innerText(),"Z");
    if (mobile) {
      await page.evaluate(async()=>{
        const b=document.querySelector(".stage").blockzero;
        await b.start({mode:"tdm",map:"testsite",rules:{botCount:7,respawn:6}});
        const m=b.match, me=m.byId(0), frame=b.frame;
        b.frame=()=>{};
        for (const p of m.list) { p.shield=0; p.brain=null; }
        frame(.05);
        m.score[me.team]=m.goal-4;
        const enemies=m.list.filter(q=>m.enemies(me,q));
        window.advance=()=>frame(.05);
        window.frag=()=>{m.hurt(enemies.shift(),me,200,"bx14");frame(.05);};
      });
      await page.tap('[data-action="ping"]');
      await page.evaluate(()=>window.advance());
      assert.equal(await page.locator(".ping:visible").count(),1);
      await page.evaluate(()=>{window.frag();window.frag();window.frag();});
      assert.match(await page.locator(".multi").innerText(),/TRIPLE KILL\s*\+100 XP/);
      assert.equal(await page.locator(".honours:visible").count(),0);
      const multi=await page.locator(".multi").boundingBox(),score=await page.locator(".match").boundingBox();
      assert.ok(multi.y>score.y+score.height && multi.y+multi.height<height/2);
      await page.evaluate(()=>window.frag());
      assert.match(await page.locator(".final-kill").innerText(),/FINAL KILL\s*VICTORY/);
      assert.equal(await page.locator(".results:visible").count(),0);
      await page.waitForFunction(()=>{
        window.advance();
        return !document.querySelector(".results").hidden;
      });
      assert.equal(await page.locator(".results h2").innerText().then(s=>s.toLowerCase()),"victory");
      assert.equal(await page.locator(".final-kill:visible").count(),0);
      assert.ok(await page.locator(".results .bz-next").isVisible());
    }
    await page.context().close();
    assert.deepEqual(errors,[]);
  }
});
