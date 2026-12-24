import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { LiveRoom } from "../worker/fps-live.js";
import { FpsParty, cleanLaunch, cleanPlan, cleanMember } from "../worker/fps-party.js";
import * as wire from "../worker/fps-protocol.js";
import { createParty } from "../src/games/blockzero/party.js";
import { dropSocket, launchOrder } from "../src/games/blockzero/live.js";
import { createNetSession } from "../src/games/blockzero/netmatch.js";
import { createDirectorySession } from "../src/games/blockzero/directory-match.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { cleanLoadout, wireId } from "../src/games/blockzero/weapons.js";

const cast = [
  { name:"Atlas", look:12, gun:"bx14", camo:"cyber_pulse" },
  { name:"Nova", look:8, gun:"osprey", camo:"chrome_carbon", ready:true },
  { name:"Ember", look:6, gun:"longbow", camo:"crimson_circuit" },
  { name:"Ghost", look:5, gun:"breach12", camo:"midnight_tatreez", ready:true },
].map(p => cleanMember(p));
const room = "FALCON", map = "testsite", url = "https://arcade.test", world = mapWorld(map);

// Keep the actual controllers, worker attachments, and launch messages on
// both sides of a socket. Only the transport and heartbeat clock are fake.
function partyOf(t, count, plan) {
  const sockets = [], service = new FpsParty({getWebSockets:()=>sockets});
  class Line {
    constructor() {
      let state = {room, at:Date.now()};
      this.server = {
        readyState:1, serializeAttachment:s=>state=structuredClone(s), deserializeAttachment:()=>structuredClone(state),
        send:data=>this.onmessage?.({data}),
      };
      sockets.push(this.server);
    }
    send(data) { service.receive(this.server, data); }
    close() { this.server.readyState=3; }
  }
  return cast.slice(0,count).map((p,i)=>{
    const member={...p}, launches=[];
    let dial;
    const controller=createParty({url:()=>url, self:()=>member, WebSocketImpl:class extends Line {
      constructor() { super(); dial=()=>this.onopen(); }
    }, onLaunch:o=>launches.push(o), timers:{
      setTimeout:fn=>fn(), clearTimeout(){}, setInterval(){}, clearInterval(){},
    }});
    t.after(()=>controller.close());
    controller.sync({room,plan:i?{...plan,team:plan.team===2?1:2}:plan});
    dial();
    controller.setReady(member.ready);
    return {controller,member,launches};
  });
}

// Exercise LiveRoom.fetch and both match protocols, including the socket
// upgrade URL. A Node Response cannot represent a 101.
function matchOf(t, mode, options={}) {
  const server = new LiveRoom({map,mode,room,...options});
  const real=globalThis.Response, pair=globalThis.WebSocketPair;
  globalThis.Response=class extends real {
    constructor(body,init) { if (init?.status===101) return init; super(body,init); }
  };
  let line;
  globalThis.WebSocketPair=class {
    constructor() {
      const client=line;
      this[0]=client;
      this[1]=client.peer={
        bufferedAmount:0, accept(){}, addEventListener(key,fn) { this[key]=fn; },
        send(data) { const bytes=data.slice(0); queueMicrotask(()=>client.onmessage?.({data:bytes.buffer??bytes})); },
        close(code) { client.readyState=3; client.onclose?.({code}); },
      };
    }
  };
  t.after(()=>{
    clearTimeout(server.timer);
    globalThis.Response=real;
    if (pair) globalThis.WebSocketPair=pair; else delete globalThis.WebSocketPair;
  });
  class Socket {
    readyState=1; bufferedAmount=0;
    constructor(address) {
      line=this;
      assert.equal(server.fetch(new Request(address)).status,101);
      queueMicrotask(()=>this.onopen?.());
    }
    send(data) { this.peer.message({data}); }
    close(code,reason) { this.peer.close(code); server.disconnect(this.peer,code,reason,true); }
  }
  async function join(member, {team=0, squad, partySize, squadSize}={}) {
    const {name,look,gun,build,camo}=member;
    const loadout=cleanLoadout({primary:gun,builds:{[gun]:build},camos:{[gun]:camo}});
    const WebSocketImpl=squad || partySize?dropSocket({squad,partySize},Socket):Socket;
    const create=mode==="domination" || options.room?createDirectorySession:createNetSession;
    const session=await create({wire,url,map,world,room:server.room,mode,team,rules:squadSize?{squadSize}:{},
      playerName:name,profile:{name,look,loadout},WebSocketImpl,voiceMode:"off",hash:""});
    t.after(()=>session.close());
    return session;
  }
  return {server,join};
}

for (const mode of ["tdm","hardpoint","domination"]) for (const count of [2,3,4]) {
  test(count+" players follow one balanced host into "+mode,async t=>{
    const plan={map,mode,team:0};
    const [host,...guests]=partyOf(t,count,plan), {server,join}=matchOf(t,mode);
    const first=await join(host.member,plan);
    host.controller.launch(launchOrder(first,plan));
    const side=server.clients.values().next().value.player.team;
    for (const {launches,member} of guests) {
      assert.equal(launches.length,1);
      assert.equal(launches[0].team,side);
      await join(member,launches[0]);
    }
    const people=server.players.filter(s=>!s.isBot);
    assert.equal(people.length,count);
    for (const member of cast.slice(0,count)) {
      const seat=people.find(s=>s.name===member.name);
      assert.equal(seat.team,side);
      assert.equal(seat.look??seat.operatorId,member.look);
      if (seat.p) assert.equal(seat.p.loadout.primary,member.gun);
      else assert.equal(seat.primary,wireId(member.gun));
    }
  });
}

test("launch validation ignores forged sides, invalid squads and sides in solo modes",()=>{
  assert.equal(cleanPlan({team:0},{team:2}).team,undefined);
  assert.equal(cleanLaunch({mode:"ffa",team:2}).team,undefined);
  assert.equal(cleanLaunch({mode:"tdm",team:"2"}).team,1);
  assert.equal(cleanLaunch({mode:"resurgence",team:1,squad:99}).squad,undefined);
  assert.equal(cleanLaunch({mode:"resurgence",squadSize:1,squad:1}).squad,undefined);
});
test("Bravo stays together in a managed room and a manual join can override the launch",async t=>{
  const plan={map,mode:"tdm",team:2}, [host,b,c,d]=partyOf(t,4,plan);
  const {join,server}=matchOf(t,plan.mode,{room:"bz_weur_"+"a".repeat(32)});
  Object.assign(b.member,{look:7,gun:"koi9"});
  b.controller.update(); b.controller.setReady(false);
  const seen=host.controller.squad.members[0];
  assert.deepEqual([seen.look,seen.gun,seen.ready],[7,"koi9",false]);
  b.controller.setReady(true);
  assert.equal(c.controller.squad.members.find(m=>m.name==="Nova").ready,true);
  host.controller.sync({room,plan:{...plan,team:0}});
  assert.equal(b.controller.squad.plan.team,undefined);
  host.controller.sync({room,plan});
  assert.equal(b.controller.squad.plan.team,2);
  const first=await join(host.member,plan);
  host.controller.launch(launchOrder(first,plan));
  for (const guest of [b,c,d]) assert.equal(guest.launches[0].team,2);
  await join(b.member,b.launches[0]); await join(c.member,c.launches[0]);
  await join(d.member,{...d.launches[0],team:1});
  assert.deepEqual([...server.clients.values()].map(c=>c.player.team),[2,2,2,1]);
});

test("explicit sides use even the last benched bot and balance follows the assigned side",async t=>{
  const {join,server}=matchOf(t,"tdm",{targetPlayers:6,botFill:false});
  for (const p of cast.slice(0,3)) await join(p,{team:1});
  assert.equal(server.pick(1).team,2);
  const host=await join(cast[3],{team:1});
  assert.equal(launchOrder(host,{map,mode:"tdm",team:1}).team,2);
  assert.equal(server.pick(0).team,2);
});

test("Resurgence fills a squad with room for four, even beyond the first two squads",async t=>{
  const plan={map,mode:"resurgence",squadSize:4};
  const [host,...guests]=partyOf(t,4,plan);
  const {join,server}=matchOf(t,plan.mode,{targetPlayers:40});
  // The first two squads each have at least one dead bot and free seats.
  await join({...cast[0],name:"Scout"},plan);
  server.players.find(s=>s.team===2).hp=0;
  const first=await join(host.member,{...plan,partySize:4});
  const order=launchOrder(first,{...plan,rules:{squadSize:4}});
  assert.equal(order.squad,3);
  host.controller.launch(order);
  for (const {member,launches} of guests) {
    assert.equal(launches[0].squad,3);
    await join(member,launches[0]);
  }
  assert.deepEqual([...server.clients.values()].map(c=>c.player.team),[1,3,3,3,3]);
  await join({...cast[1],name:"Late"},order);
  assert.equal([...server.clients.values()].at(-1).player.team,1,"a full squad cannot evict a player");
  assert.equal(new Set(server.players.map(s=>s.id)).size,server.players.length);
});

test("without bots a delayed guest takes the open seat next to their host",async t=>{
  const {join,server}=matchOf(t,"resurgence",{botFill:false,squadSize:4});
  await join(cast[0]);
  const host=await join(cast[1],{partySize:4});
  const order=launchOrder(host,{mode:"resurgence",map});
  assert.equal(order.squad,2);
  await join(cast[2]);
  await join(cast[3],order);
  assert.deepEqual(server.players.map(p=>[p.id,p.team]),[[1,1],[5,2],[2,1],[6,2]]);
});

// With the dev assets built (npm run build), set BZ_SQUAD_PLAYWRIGHT to
// Playwright's index.mjs. BZ_SQUAD_CAPTURE=1 refreshes the nine QA images.
const playwright=process.env.BZ_SQUAD_PLAYWRIGHT;
test("the staged squad renders in CPU Chromium at all nine sizes and counts",
  {skip:!playwright, timeout:480000},async t=>{
  const {chromium}=await import(playwright), {createServer}=await import("vite");
  const server=await createServer({server:{host:"127.0.0.1",port:0,hmr:false},logLevel:"error"});
  await server.listen();
  t.after(()=>server.close());
  const browser=await chromium.launch({headless:true,env:{...process.env,LIBGL_ALWAYS_SOFTWARE:"1"},
    args:["--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
      "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox"]});
  t.after(()=>browser.close());

  for (const [width,height] of [[390,844],[1440,900],[1920,1080]]) {
    const mobile=width===390, errors=[], files=[];
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    page.setDefaultTimeout(90000);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{
      if (m.type()==="error" || /GL_INVALID|WebGL: (?:INVALID|OUT_OF_MEMORY|CONTEXT_LOST)/i.test(m.text())) errors.push(m.text());
    });
    page.on("response",r=>{
      const path=new URL(r.url()).pathname;
      if (path.includes("/weapons/") && r.ok()) files.push(path.split("/").pop());
    });
    // Start on a field operator for one run. Hold both extra families back
    // until friends are already on stage, including an in-flight look swap.
    const gate=Promise.withResolvers();
    if (mobile) await page.route(/\/(street|cyber)\.glb\?/,async route=>{ await gate.promise; await route.continue(); });
    await page.addInitScript(look=>localStorage.setItem("blockzero.profile.v1",JSON.stringify({
      name:"Atlas",look,loadout:{primary:"bx14",camos:{bx14:"cyber_pulse"}},settings:{motion:false},
    })),mobile?2:12);
    await page.goto(server.resolvedUrls.local[0]+"?game=blockzero",{waitUntil:"domcontentloaded"});
    // On software rendering the solo cover is ready before the 3D squad.
    await page.waitForFunction(()=>document.querySelector(".stage")?.blockzero?.lobby);
    assert.equal(await page.evaluate(()=>document.querySelector(".stage").blockzero.theatre.cover),true);
    await page.locator(".poster").evaluate(img=>img.decode());
    assert.match(await page.locator(".poster").getAttribute("src"),/\/blockzero-art\.webp$/);
    assert.equal(await page.locator(".framing").isVisible(),false);
    assert.equal(await page.locator("nav .connection.guest").isVisible(),true);
    assert.ok(await page.locator("nav").evaluate(nav=>nav.scrollWidth<=nav.clientWidth+1));
    const driver=await page.evaluate(async()=>{
      await document.fonts.ready;
      const bz=window.game=document.querySelector(".stage").blockzero, gl=bz.theatre.renderer.getContext();
      // Read the actual bone texture rows and material uniforms used by the
      // renderer. A label alone cannot prove an operator made it on screen.
      window.models=()=>{
        const scene=bz.theatre.post.overlay.scene;
        const batches=scene.children.filter(o=>o.name==="operators" && o.visible).map(group=>{
          const mesh=group.children[1], shader={uniforms:{},vertexShader:"",fragmentShader:""};
          mesh.material.userData.after(shader);
          const {uBones,uPortrait,uBlend}=shader.uniforms, {data,width}=uBones.value.image;
          const looks=[];
          for(let i=0;i<mesh.instanceCount;i++) if(mesh.getVisibleAt(i)) looks.push(data[((i+1)*width-2)*4+3]);
          return {id:mesh.uuid,looks,studio:!!uPortrait,portrait:!!uPortrait?.value && uBlend.value>0};
        });
        batches.sort((a,b)=>Number(b.studio)-Number(a.studio));
        return {batches,rifles:scene.children.filter(o=>o.visible && !o.matrixAutoUpdate).map(o=>o.uuid),error:gl.getError()};
      };
      bz.lobby.update({queue:"online",room:"FALCON"});
      return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    });
    assert.match(driver,/SwiftShader/);
    const show=async members=>{
      await page.evaluate(members=>{
        game.lobby.update({party:{selfId:1,host:true,hostId:1,ready:true,count:members.length+1,
          members:members.map((m,i)=>({...m,id:i+2})),plan:{mode:"tdm",map:"testsite"}}});
      },members);
      await page.waitForFunction(()=>game.theatre.post?.overlay && !document.querySelector(".stage").dataset.hero);
    };
    const wait=async members=>{
      await page.waitForFunction(looks=>{
        const {batches,rifles}=models();
        return batches[0]?.portrait && !batches[1]?.portrait && batches[1]?.looks.join()===looks.join()
          && rifles.length===looks.length && document.querySelectorAll(".squad-tag.placed:not(.away)").length===looks.length;
      },members.map(m=>m.look));
      return page.evaluate(async()=>{
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return models();
      });
    };
    if (mobile) {
      try {
        await show([{...cast[1],look:3},cast[2]]);
        await page.waitForFunction(()=>models().batches[1]?.looks[0]===3);
        // A new friend waits for their own mesh. Never show an unrelated placeholder.
        assert.deepEqual((await page.evaluate(()=>models())).batches[1].looks,[3]);
        await show([{...cast[1],look:3},{...cast[2],look:1}]);
        await page.waitForFunction(()=>models().batches[1]?.looks.join()==="3,1");
        await show(cast.slice(1,3));
        // Both stay visible in their previous outfits until the held packs arrive.
        assert.deepEqual((await page.evaluate(()=>models())).batches[1].looks,[3,1]);
      } finally { gate.resolve(); }
      await wait(cast.slice(1,3));
      for (const action of ["studio","inspect:12","default","page:home"])
        await page.locator('[data-do="'+action+'"]').click();
      await page.waitForFunction(()=>models().batches[0]?.looks[0]===12);
    }
    for (const count of [2,3,4]) {
      const members=cast.slice(1,count), label=width+"x"+height+" "+count+"p";
      await show(members);
      const state=await wait(members);
      assert.equal(state.error,0,label);
      assert.deepEqual(state.batches.map(b=>b.looks),[[12],members.map(m=>m.look)],label);
      assert.equal(new Set(state.rifles).size,count-1);
      const layout=await page.evaluate(()=>{
        const rect=e=>e.getBoundingClientRect().toJSON();
        const tags=[...document.querySelectorAll(".squad-tag")];
        const boxes=[...document.querySelectorAll(".brand,.squad-bar,.setup,.framing,nav")].map(rect);
        const overlaps=(a,b)=>a.right>b.left && b.right>a.left && a.bottom>b.top && b.bottom>a.top;
        const faults=[];
        for (const tag of tags) {
          const r=rect(tag);
          if (!r.width || !r.height || r.left<0 || r.right>innerWidth || r.top<0 || r.bottom>innerHeight ||
              boxes.some(b=>overlaps(r,b)) || [...tag.querySelectorAll("span,small")].some(e=>e.scrollWidth>e.clientWidth))
            faults.push(tag.textContent);
          boxes.push(r);
        }
        const overflow=Math.max(...[document.documentElement,...document.querySelectorAll(".stage,.lobby,.lobby main,.home,.brand,.champion,.setup")].map(e=>e.scrollWidth-e.clientWidth));
        return {faults,overflow,ready:tags.map(e=>!!e.querySelector(".lit")),names:tags.map(e=>e.querySelector("span").textContent)};
      });
      assert.deepEqual(layout,{faults:[],overflow:0,ready:members.map(m=>m.ready),names:members.map(m=>m.name)},label);
      assert.deepEqual(errors,[],label);
      if (process.env.BZ_SQUAD_CAPTURE==="1") {
        const dir=new URL("../docs/performance/blockzero-wave13a/"+width+"x"+height+"/",import.meta.url);
        await mkdir(dir,{recursive:true});
        const cdp=await page.context().newCDPSession(page);
        const {data}=await cdp.send("Page.captureScreenshot",{format:"webp",quality:95});
        await cdp.detach();
        await writeFile(new URL("squad-"+count+"p.webp",dir),Buffer.from(data,"base64"));
      }
      t.diagnostic(label+" · SwiftShader · no errors, collisions or overflow");
    }
    for (const name of ["street.glb","cyber.glb","skins.webp",...cast.map(m=>m.gun+".glb")]) assert.ok(files.includes(name),name);
    const before=await page.evaluate(()=>models());
    const plate=await page.locator('[data-member="2"]').elementHandle();
    const swapped=[{...cast[1],look:7,ready:false},...cast.slice(2)];
    await show(swapped);
    const after=await wait(swapped);
    assert.equal(after.batches[1].id,before.batches[1].id);
    assert.deepEqual(after.rifles,before.rifles);
    assert.ok(await plate.evaluate(e=>e.isConnected && e.classList.contains("placed")));
    assert.equal(await page.locator('[data-member="2"] .lit').count(),0);
    assert.equal(await page.locator('[data-member="2"] small').textContent(),"ACE");
    await show(cast.slice(1));
    assert.deepEqual(await wait(cast.slice(1)),before);
    assert.equal(await page.locator('[data-member="2"] .lit').count(),1);
    if (mobile) {
      for (const id of ["gear","face"]) {
        await page.locator('[data-do="frame:'+id+'"]').click();
        await page.waitForFunction(()=>models().batches.length===1 && !models().rifles.length &&
          !document.querySelector(".squad-tag:not(.away)"));
      }
      await page.locator('[data-do="frame:full"]').click();
      assert.deepEqual(await wait(cast.slice(1)),before);
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
