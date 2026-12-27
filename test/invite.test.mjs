import { test } from "node:test";
import assert from "node:assert/strict";
import { chatShare, entryMode, viewerLink, viewStream } from "../src/invite.js";
import { watchKey } from "../src/watch-key.js";

const token="0123456789abcdef".repeat(2);
const origin="https://app.botbento.com";
test("a late seat reaches the connected shell under a sheet but invites stay disabled",()=>{
 const calls=[],parent={postMessage:(data,to)=>calls.push([data,to])};
 const win=Object.assign(new EventTarget(),{parent,location:{origin:"https://arcade.botbento.com"}});
 const ctl=new AbortController(),bridge=chatShare(win,ctl.signal),seat="c".repeat(32);
 const announce=enabled=>win.dispatchEvent(Object.assign(new Event("message"),{
   data:{type:"botbento.arcade.chat.v1",enabled,visible:false},source:parent,origin
 }));
 calls.length=0;
 bridge.rememberSeat(token,seat);
 announce(true);
 assert(!bridge.party("blockzero",token));
 bridge.rememberSeat(token,seat);
 announce(false);
 bridge.rememberSeat(token,seat);
 announce(true);
 ctl.abort();bridge.rememberSeat(token,seat);
 assert.deepEqual(calls,[[{type:"botbento.arcade.seat.v1",code:token,seat},origin]]);
});
test("one tap modes, invitation and spectator links are distinct", async () => {
  for(const mode of ["host","solo"]) assert.deepEqual(entryMode("#"+mode),{mode});
  for(const mode of ["watch","race","join"]) assert.deepEqual(entryMode("#"+mode+"="+token),{mode,key:token});
  for(const hash of ["#race","#watch=expired","#join="+token+"0","#watch="+token+"&race="+token,"#WATCH="+token.toUpperCase()]){
    assert.equal(entryMode(hash).mode,"invalid");
  }
  assert.equal(entryMode("#asset-skyloom").mode,"menu");
  const race="https://arcade.botbento.com/skyloom.html?level=expert&paint=dd3344#race="+token;
  const link=await viewerLink(race);
  assert.equal(link,race.split("#")[0]+"#watch="+await watchKey(token));
  assert(!link.includes(token));
  await assert.rejects(viewerLink(link));
});
test("only the actual BotBento parent can enable draft actions, with no account or chat metadata",()=>{
  const sends=[];
  const window=Object.assign(new EventTarget(),{
    parent:{postMessage:(...m)=>sends.push(m)},
    location:{origin:"https://arcade.botbento.com"}
  });
  const ctl=new AbortController();
  const bridge=chatShare(window,ctl.signal);
  const enabled=[];
  const remove=bridge.listen(value=>enabled.push(value));
  assert.deepEqual(sends,[[{type:"botbento.arcade.ready.v1"},origin]]);
  function incoming(source,from,enabled){
    const event=Object.assign(new Event("message"),{source,origin:from,data:{type:"botbento.arcade.chat.v1",enabled}});
    window.dispatchEvent(event);
  }
  incoming(window.parent,origin+".invalid",true);
  incoming({},origin,true);
  assert.equal(bridge.draft("race",token),false);
  assert.deepEqual(enabled,[false]);
  incoming(window.parent,origin,true);
  assert.deepEqual(enabled,[false,true]);
  assert.equal(bridge.draft("race",token+"extra"),false);
  assert.equal(bridge.draft("other",token),false);
  assert.equal(bridge.draft("watch",token),true);
  assert.deepEqual(sends.at(-1),[{type:"botbento.arcade.draft.v1",mode:"watch",token},origin]);
  assert.equal(sends.length,2);
  remove();
  ctl.abort();
  assert.equal(bridge.draft("race",token),false);
  assert.equal(chatShare({parent:null},ctl.signal),null);
});
test("no idle view traffic, late and paused sync, one finish and no spectator control",()=>{
  const events=[],s=viewStream(m=>events.push(structuredClone(m)));
  const run={ticks:25};
  s.update(run);
  s.sync();
  assert.equal(events.length,0);
  s.roster(1);s.sync();s.update(run);
  assert.deepEqual(events,[{type:"view",run}]);
  run.ticks++;s.update(run);s.sync();
  s.roster(0);run.ticks++;s.update(run);
  s.finish(run);s.finish(run);s.update({ticks:200});
  s.roster(3);s.sync();
  assert.deepEqual(events.map(e=>[e.type,e.run.ticks]),[["view",25],["view",26],["view",26],["finish",27],["view",27]]);
  s.roster(9);s.sync();assert.equal(events.length,5);
});
test("editions need an active, visible and compatible BotBento host and carry no destination",()=>{
  for(const native of [false,true]){
    const messages=[],ctl=new AbortController();
    const win=Object.assign(new EventTarget(),{
      location:{origin:"https://arcade.botbento.com"},
      navigator:{userAgent:"Browser BotBentoArcade/1"},document:new EventTarget(),
      ReactNativeWebView:{postMessage:json=>messages.push(JSON.parse(json))}
    });
    win.parent=native?win:{postMessage:(data,to)=>{assert.equal(to,origin);messages.push(data)}};
    const bridge=chatShare(win,ctl.signal),paint="expert-ea2043",garden="v1-148-2eac2d4543d53a91";
    function availability(flags={},source=win.parent,from=origin){
      const packet={type:"botbento.arcade.chat.v1",enabled:true,visible:true,editions:true,...flags};
      const data=native?JSON.stringify(packet):packet;
      (native?win.document:win).dispatchEvent(Object.assign(new Event("message"),{source,origin:from,data}));
    }
    availability({},{});
    if(!native)availability({},win.parent,"https://example.org");
    assert(!bridge.canEdit);assert(!bridge.edition(paint));
    availability({editions:undefined});
    assert(!bridge.canEdit);assert(!bridge.edition(garden));
    availability();assert(bridge.canEdit);
    for(const code of [null,{},paint.toUpperCase(),token,paint+"#race="+token,garden+"?a=b"])
      assert(!bridge.edition(code));
    assert(bridge.edition(paint));assert(bridge.edition(garden));
    for(const flags of [{enabled:false},{visible:false},{editions:false}]){
      availability(flags);assert(!bridge.canEdit);assert(!bridge.edition(paint));
      availability();assert(bridge.canEdit);
    }
    ctl.abort();assert(!bridge.canEdit);assert(!bridge.edition(paint));
    assert.deepEqual(messages,[{type:"botbento.arcade.ready.v1"},
      {type:"botbento.arcade.edition.v1",code:paint},{type:"botbento.arcade.edition.v1",code:garden}]);
  }
});
test("native WebView enables only in the Arcade shell and sends an unsent invitation",()=>{
  const messages=[];
  const win=Object.assign(new EventTarget(),{
    location:{origin:"https://arcade.botbento.com"},
    navigator:{userAgent:"Browser"},
    document:new EventTarget(),
    ReactNativeWebView:{postMessage:json=>messages.push(JSON.parse(json))}
  });
  win.parent=win;
  const ctl=new AbortController();
  assert.equal(chatShare(win,ctl.signal),null);
  win.navigator.userAgent+=" BotBentoArcade/1";
  const bridge=chatShare(win,ctl.signal);
  assert.equal(bridge.draft("watch",token),false);
  const channel=(target,data,source)=>target.dispatchEvent(Object.assign(new Event("message"),{data,source}));
  const availability=enabled=>JSON.stringify({type:"botbento.arcade.chat.v1",enabled});
  channel(win.document,"{");
  channel(win.document,availability(true),{});
  assert.equal(bridge.draft("watch",token),false);
  channel(win.document,availability(true));
  assert.equal(bridge.draft("watch",token),true);
  channel(win,availability(false));
  assert.equal(bridge.draft("race",token),false);
  channel(win,availability(true));
  ctl.abort();
  assert.equal(bridge.draft("race",token),false);
  assert.deepEqual(messages,[{type:"botbento.arcade.ready.v1"},{type:"botbento.arcade.draft.v1",mode:"watch",token}]);
});
test("minimizing suspends the surface and its draft permission until reopened",()=>{
 const win=Object.assign(new EventTarget(),{
   parent:{postMessage(){}},location:{origin:"https://arcade.botbento.com"}
 });
 const ctl=new AbortController(),bridge=chatShare(win,ctl.signal);
 const states=[];
 const send=(visible,source=win.parent)=>win.dispatchEvent(Object.assign(new Event("message"),{
   data:{type:"botbento.arcade.chat.v1",visible,enabled:true},source,origin
 }));
 bridge.onVisibility(v=>states.push(v));
 send(true);send(false,{});assert.equal(bridge.hidden,false);
 send(false);send(false);
 assert.equal(bridge.hidden,true);
 assert(!bridge.draft("race",token));
 send(true);
 assert.equal(bridge.hidden,false);assert(bridge.draft("race",token));
 ctl.abort();send(false);assert.deepEqual(states,[false,true]);
});

test("managed watch links belong to the shooter only",()=>{
  const hash="#watch=bz_me_"+token+"&map=depot";
  assert.equal(entryMode(hash,"blockzero").mode,"menu");
  assert.equal(entryMode(hash,"ironroad").mode,"invalid");
});

test("playing lifecycle is a boolean only, including disposal in a match",async()=>{
  const {inviteFpsChat,fpsMatchCard}=await import("../src/invite.js");
  const room={roomId:"private",map:"depot",mode:"tdm",ticket:"secret",handle:"secret"};
  for (const native of [true,false]) {
    const sent=[],ctl=new AbortController(),win=Object.assign(new EventTarget(),{
      document:new EventTarget(),location:{origin:"https://arcade.botbento.com"},
      navigator:{userAgent:"BotBentoArcade/1"},ReactNativeWebView:{postMessage:s=>sent.push(JSON.parse(s))}});
    win.parent=native?win:{postMessage(m,o){assert.equal(o,"https://app.botbento.com");sent.push(m);}};
    const bridge=chatShare(win,ctl.signal);
    bridge.playing(1);bridge.playing(false);
    inviteFpsChat(win,room);
    bridge.playing(true);ctl.abort();bridge.playing(true);
    const playing=active=>({type:"botbento.arcade.playing.v1",active});
    assert.deepEqual(sent,[{type:"botbento.arcade.ready.v1"},playing(true),playing(false),
      {type:"botbento.arcade.match.v1",card:fpsMatchCard(room)},playing(true),playing(false)]);
  }
});

test("solo, multiplayer and Lantern report only active player time to the host",async()=>{
  const {reportPlay}=await import("../src/invite.js");
  const sent=[],ctl=new AbortController(),win=Object.assign(new EventTarget(),{
    parent:{postMessage:m=>sent.push(m)},location:{origin:"https://arcade.botbento.com"}});
  const bridge=chatShare(win,ctl.signal);
  for (const mode of ["loading","ready","menu"]) reportPlay(bridge,mode);
  reportPlay(bridge,"play",{spectator:true});
  reportPlay(bridge,"play",{hidden:true});
  assert.equal(sent.length,1);
  for (const end of ["paused","ended","menu","disconnected"]) {
    reportPlay(bridge,"play");
    reportPlay(bridge,"play");
    if (end==="disconnected") reportPlay(bridge,"play",{disconnected:true});
    else reportPlay(bridge,end);
  }
  reportPlay(bridge,"play");ctl.abort();
  assert.deepEqual(sent.slice(1),Array.from({length:10},(_,i)=>({type:"botbento.arcade.playing.v1",active:i%2===0})));
});

test("standalone BotBento invite copies only the direct join link before opening chat",async()=>{
  const {inviteFpsChat,fpsMatchCard,fpsChatUrl}=await import("../src/invite.js");
  const room={roomId:"HELLO",map:"skydeck",mode:"tdm",ticket:"secret"};
  const calls=[],win={navigator:{clipboard:{async writeText(value){await null;calls.push(value);}}},
    open:(...args)=>calls.push(args)};
  win.parent=win;
  await inviteFpsChat(win,room,text=>calls.push(text));
  assert.deepEqual(calls,[fpsMatchCard(room).joinUrl,"Invite link copied — paste in BotBento Chat or open BotBento",
    [fpsChatUrl(room),"_blank","noopener,noreferrer"]]);
  win.navigator.clipboard.writeText=async()=>{throw new Error("permission denied");};
  await inviteFpsChat(win,room,text=>calls.push(text));
  assert.equal(calls[3],"Copy this invite link: "+fpsMatchCard(room).joinUrl);
  assert.deepEqual(calls[4],calls[2]);
});
