import test from "node:test";
import assert from "node:assert/strict";
import { takeSeat, apply, depart, snapshot, handleParty } from "../worker/party.js";
import { titles } from "../src/catalog.js";
import { coopConfig } from "../src/coop.js";
import { panelView, partyName, suggestedName } from "../src/party-view.js";

const games = new Set(titles.map(g => g.id));

test("the editor offers only a party-safe name, and only saving changes a seat", () => {
  const p=create(), a=takeSeat(p,"holder"), b=takeSeat(p,"friend");
  const profile={canSync:true,handle:"d-1",displayName:"نور"};
  const name=suggestedName(profile);
  assert.equal(name,"نور");
  assert.equal(suggestedName(null),"");
  assert.equal(suggestedName({...profile,canSync:false}),"");
  assert.equal(suggestedName({...profile,displayName:"user@example.org"}),"");
  assert.equal(suggestedName({...profile,displayName:"Very long display name"}),"d-1");
  assert.equal(partyName("  "),"");
  assert.equal(partyName("<script>"),"");
  const editor=panelView(snapshot(p,a),"name",true);
  assert.match(editor,/type="button" class="pt-suggestion" hidden/);
  assert.doesNotMatch(editor,/<form\b/,"BotBento blocks HTML form submission in the game frame");
  assert.match(editor,/data-do="save"/);
  assert.doesNotMatch(JSON.stringify(snapshot(p,b)),/نور|d-1/);
  send(p,a,"name",{name});
  assert.match(panelView(snapshot(p,b),"",true),/نور/);
  assert.doesNotMatch(JSON.stringify(snapshot(p,b)),/d-1/);
});

test("party switcher keeps the current title first and distinguishes party capacity from game limits", () => {
  const p=create(), a=takeSeat(p,"holder"), b=takeSeat(p,"friend");
  send(p,a,"select",{game:"bentokitchen"});
  const picker=panelView(snapshot(p,a),"games",true);
  assert.match(picker,/type="search".*aria-controls="pt-games"/);
  assert.equal(picker.match(/data-do="select"/g).length,games.size);
  assert.match(picker.match(/<button data-do="select"[^>]+>/)[0],/data-id="bentokitchen" aria-pressed="true"/);
  assert.match(picker,/Cooking<em>2 players only/);
  const view=()=>panelView(snapshot(p,a),"",true);
  assert.match(view(),/Party size <small>2 \/ 4/);
  assert.match(view(),/1 of 2 ready/);
  send(p,b,"ready",{ready:true});
  assert.match(view(),/Play together/);
});
const create = () => ({host:0, seats:[], round:0, game:"blockzero", phase:"lobby"});
const send = (p, n, action, extra) => apply(p, n, {round:p.round, action, ...extra}, games, 1000);

test("one party launches every game, with a fresh room and a load barrier for every round", () => {
  const p = create(), rooms = new Set();
  const a = takeSeat(p,"holder"), b = takeSeat(p,"friend");
  for (const game of games) {
    assert.equal(send(p,b,"select",{game}),false);
    assert.equal(send(p,a,"select",{game}),true);
    assert.equal(send(p,a,"launch"),false);
    assert.equal(send(p,b,"ready",{ready:true}),true);
    assert.equal(send(p,b,"launch"),false);
    assert.equal(send(p,a,"launch"),true);
    assert.equal(send(p,a,"loaded"),true);
    assert.equal(p.phase,"loading");
    assert.equal(snapshot(p,b).room,undefined);
    assert.equal(send(p,b,"loaded",{round:p.round-1}),false);
    assert.equal(send(p,b,"loaded"),true);
    const actor = snapshot(p,a), friend = snapshot(p,b);
    assert.equal(actor.game,game);
    assert.equal(actor.phase,"playing");
    assert.equal(actor.room,friend.room);
    assert.match(actor.room,/^[a-f0-9]{32}$/);
    assert.equal(rooms.has(actor.room),false);
    rooms.add(actor.room);
    assert.doesNotMatch(JSON.stringify(actor),/holder|friend|proof/);
  }
});

test("late arrivals wait, a failed load releases everyone and only the current host can choose", () => {
  const p = create(), a = takeSeat(p,"a"), b = takeSeat(p,"b");
  assert.equal(send(p,a,"select",{game:"https://invalid.example"}),false);
  send(p,b,"ready",{ready:true}); send(p,a,"launch");
  const c = takeSeat(p,"c");
  assert.equal(send(p,c,"loaded"),false);
  send(p,b,"loaded"); send(p,a,"loaded");
  assert.equal(snapshot(p,c).room,undefined);
  assert.equal(takeSeat(p,"b"),b);
  depart(p,a,1600);
  assert.equal(p.host,b);
  assert.equal(takeSeat(p,"a"),a);
  assert.equal(p.host,b);
  send(p,b,"select",{game:"apexgt"});
  for (const n of [a,c]) send(p,n,"ready",{ready:true});
  send(p,b,"launch");
  assert.equal(p.phase,"loading");
  depart(p,c,2000);
  assert.equal(p.phase,"lobby");
  assert.equal(p.room,undefined);
  takeSeat(p,"d");
  assert.equal(takeSeat(p,"e"),undefined);
  depart(p,c,2100,true);
  assert.equal(takeSeat(p,"e"),c);
});

test("a paired game keeps the whole party and offers a larger game before launch", () => {
  const pairs=titles.filter(g=>coopConfig(g)?.twoOnly);
  assert.ok(pairs.length>=5);
  for (const {id:game} of pairs) {
    const p=create(), a=takeSeat(p,"one"), b=takeSeat(p,"two");
    send(p,a,"select",{game});
    send(p,b,"ready",{ready:true});
    const c=takeSeat(p,"three");
    send(p,c,"ready",{ready:true});
    assert.equal(send(p,a,"launch"),false,game);
    assert.equal(p.phase,"lobby");
    assert.equal(p.room,undefined);
    assert.match(panelView(snapshot(p,a),"",true),/2 players only/);
    assert.doesNotMatch(panelView(snapshot(p,a),"",true),/data-do="launch"/);
    assert.match(panelView(snapshot(p,a),"games",false),new RegExp('data-id="'+game+'"[^>]*disabled'));
    assert.ok(send(p,a,"select",{game:"blockzero"}));
    for (const n of [b,c]) send(p,n,"ready",{ready:true});
    assert.ok(send(p,a,"launch"));
    for (const n of [a,b,c]) send(p,n,"loaded");
    assert.equal(snapshot(p,a).room,snapshot(p,c).room);
    assert.equal(p.phase,"playing");
    assert.equal(p.seats.length,3);
  }
});

test("a two-player match regroups when a partner goes back, leaves or needs to wait", () => {
  for(const action of ["back","leave","standby"]){
    const p=create(), a=takeSeat(p,"one"), b=takeSeat(p,"two");
    send(p,a,"select",{game:"bentokitchen"});
    send(p,b,"ready",{ready:true});
    send(p,a,"launch");
    send(p,a,"loaded");send(p,b,"loaded");
    assert.equal(p.phase,"playing");
    if(action==="leave")depart(p,b,1200,true);
    else assert.ok(send(p,b,action));
    assert.equal(p.phase,"lobby",action);
    assert.equal(p.room,undefined);
    assert.equal(takeSeat(p,"one"),a);
  }
});

test("a reopened tab waits out a locked race, and a duel can regroup without a new invite", () => {
  for(const game of ["coastline","ironveil"]){
    const p=create(), a=takeSeat(p,"a"), b=takeSeat(p,"b");
    send(p,a,"select",{game});send(p,b,"ready",{ready:true});send(p,a,"launch");
    send(p,b,"loaded");send(p,a,"loaded");
    const room=snapshot(p,b).room;
    depart(p,a,1100);
    assert.equal(takeSeat(p,"a"),a);
    assert.equal(send(p,a,"standby"),true);
    assert.equal(snapshot(p,a).room,undefined);
    assert.equal(p.host,b);
    assert.equal(p.seats.length,2);
    if(game==="ironveil")assert.equal(p.phase,"lobby");
    else {
      assert.equal(snapshot(p,b).room,room);
      assert.equal(send(p,b,"back"),true);
    }
    assert.equal(send(p,a,"ready",{ready:true}),true);
    assert.equal(send(p,b,"launch"),true);
    assert.notEqual(p.room,room);
  }
});

test("only first-party, rate-limited sockets can address a party, with no ambient credentials", async () => {
  const origin = "https://arcade.botbento.com";
  const code = "a".repeat(32), seat = "b".repeat(32);
  const call = (ref, proto, env = {}, suffix = "") => handleParty(new Request(origin+"/v1/party"+suffix,
    {headers:{Upgrade:"websocket", Origin:ref, Cookie:"private", Authorization:"private",
      "Sec-WebSocket-Protocol":proto}}),env,origin,games);
  const proto = "bb-party-v1, join."+code+", seat."+seat;
  assert.equal((await call("https://other.example",proto)).status,403);
  assert.equal((await call(origin,proto,{},"?seat="+seat)).status,403);
  assert.equal((await call(origin,proto+"x")).status,400);
  assert.equal((await call(origin,proto,{READS:{limit:()=>({success:false})}})).status,429);
  const forwarded = await call(origin,proto,{READS:{limit:()=>({success:true})},
    ARCADE:{idFromName:name=>name, get:name=>({fetch:r=>({name,r})})}});
  assert.equal(forwarded.name,"party:"+code);
  assert.equal(forwarded.r.url,"https://arcade.internal/v1/party");
  for (const h of ["Cookie","Authorization","Origin"]) assert.equal(forwarded.r.headers.has(h),false);
});
