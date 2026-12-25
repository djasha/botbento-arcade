import { submitAutomaticScore } from "../src/online.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { body, playerId, table, maxBody } from "../worker/board.js";
import { Match } from "../worker/match.js";
import { digest } from "../worker/social.js";
import { createRival } from "../src/rival.js";
import { createReplay, record } from "../src/replay.js";
import { createSimulation } from "../src/verify-run.js";

function board(){
  const db=new DatabaseSync(":memory:");
  return { scores: table({exec(sql,...values){return db.prepare(sql).all(...values)}}),db };
}
function full(game,difficulty="standard"){
  const bot=createRival(game,difficulty);
  while(!bot.snapshot().finished)bot.step();
  return bot.exportReplay();
}
test("a player posts a reproducible result and can remove it without publishing inputs",async()=>{
  const {scores,db}=board(),key="ab".repeat(24);
  const id=await playerId(key,"breakwater/standard");
  assert.notEqual(await playerId(key,"breakwater/expert"),id);
  assert.equal(await playerId("abc","breakwater/standard"),undefined);
  const log=full("breakwater");
  const first=scores.submit(id,log,"breakwater","standard");
  assert.deepEqual(Object.keys(first.rows[0]),["rank","name","score"]);
  assert.equal(first.rows[0].score,first.score);
  assert.equal(first.rows[0].name,first.name);
  assert.ok(first.score>0);
  assert.ok(!JSON.stringify(first).includes(id));
  assert.ok(!JSON.stringify(first).includes(key));
  const log2=createReplay("breakwater");let end;
  const sim=createSimulation(log2,x=>{end=x});
  sim.reset();
  while(!end)sim.update(1/60,record(log2,{x:0,y:0}));
  assert.ok(end.score<first.score);
  if(end.score>0)scores.submit(id,log2,"breakwater","standard");
  assert.equal(scores.read()[0].score,first.score);
  assert.equal(scores.submit(id,log,"breakwater","expert"),null);
  assert.equal(scores.submit(id,log,"skyloom","standard"),null);
  assert.equal(scores.submit(id,{...log,score:1900},"breakwater","standard"),null);
  assert.equal(scores.submit(id,{...log,ticks:log.ticks-2},"breakwater","standard"),null);
  scores.remove("someone-else");
  assert.equal(scores.read().length,1);
  scores.remove(id);
  assert.deepEqual(scores.read(),[]);
  db.close();
});
test("only an account-verified scoped score gets a username, including in recent scores", async t=>{
  const {scores,db}=board(), key="12".repeat(24);
  t.after(()=>db.close());
  const player=await playerId(key,"breakwater/standard"), run=full("breakwater");
  let mode="ok";
  const check=t.mock.method(globalThis,"fetch",async (url,init)=>{
    assert.equal(url,"https://app.botbento.com/api/arcade/leaderboard-name");
    assert.equal(init.credentials,"omit");
    assert.equal(init.redirect,"error");
    const proof=JSON.parse(init.body);
    assert.deepEqual(proof,{handle:"bento_12",gameId:"breakwater",difficulty:"standard",player});
    if(mode==="offline")throw new TypeError("unavailable");
    return Response.json({name:mode==="ok" ? "@bento_12" : "@somebody_else"});
  });
  assert.equal(await scores.submit(player,{...run,score:900},"breakwater","standard","bento_12"),null);
  const guest=scores.submit(player,run,"breakwater","standard");
  assert.ok(!guest.name.startsWith("@"));
  assert.equal(check.mock.callCount(),0);
  const linked=await scores.submit(player,run,"breakwater","standard","bento_12");
  assert.equal(linked.name,"@bento_12");
  assert.deepEqual(linked.rows,[{rank:1,name:"@bento_12",score:guest.score}]);
  const adapter={exec(sql,...values){return db.prepare(sql).all(...values)}};
  assert.equal(digest(adapter,scores).top.name,linked.name);
  assert.equal(digest(adapter,scores).recent[0].name,linked.name);
  assert.ok(!JSON.stringify(linked).includes(player));
  for(mode of ["wrong","offline"]){
    const result=await scores.submit(player,run,"breakwater","standard","bento_12");
    assert.deepEqual(result,guest);
  }
  await scores.submit(player,run,"breakwater","standard","bento_12");
  scores.remove(player);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM board_names").get().n,0);
  assert.equal(check.mock.callCount(),4);
});
test("standings have a bounded size, deterministic ranks and no duplicate player rows",async()=>{
  const {scores,db}=board();
  const log=full("afterglow");
  for(let i=0;i<53;i++){
    const id=await playerId(i.toString(16).padStart(48,"0"),"afterglow/standard");
    scores.submit(id,log,"afterglow","standard");
  }
  const top=scores.read();
  assert.equal(top.length,50);
  assert.equal(db.prepare("SELECT count(1) AS n FROM runs").get().n,50);
  assert.deepEqual(top.map(s=>s.rank),Array.from({length:50},(_,i)=>i+1));
  assert.deepEqual(top,scores.read());
  db.close();
});
test("JSON submission limits include bytes received even without a length header",async()=>{
  const request=(s,type="application/json")=>new Request("https://example.test/",{method:"POST",body:s,headers:{"Content-Type":type}});
  const data={key:"ab".repeat(24),run:full("coastline")};
  assert.deepEqual(await body(request(JSON.stringify(data))),data);
  assert.equal(await body(request(JSON.stringify(data),"text/plain")),undefined);
  assert.equal(await body(request("{")),undefined);
  assert.equal(await body(request("[]")),undefined);
  assert.equal(await body(request(JSON.stringify({x:"🌊".repeat(maxBody/3)}))),undefined);
});
for(const game of ["frostline","starvault","ironroad","wreckforge","apexgt","blockzero"]) test(game+" automatically ranks the verified personal best",async()=>{
  const {scores,db}=board();
  try {
    const log=full(game);
    const id=await playerId("ab".repeat(24),game+"/standard");
    let result;
    const online={
      name:()=>result.name,
      submit:run=>result=scores.submit(id,run,game,"standard"),
    };
    const rank=await submitAutomaticScore({online,log,score:1,improved:true,race:false});
    assert.equal(rank.rank,1);
    assert.ok(result.score>3000);
    assert.equal(scores.submit(id,{...log,score:999999},game,"standard"),null);
  } finally { db.close(); }
});

for(const game of ["skyloom","frostline","starvault","ironroad","wreckforge","apexgt","blockzero"]) test(game+" private race starts once with two people and only verified finishes count",()=>{
  const entrants=[1,2].map(number=>({
    state:{number,game,difficulty:"standard",born:Date.now(),start:0,stamp:0,progress:0,finished:false},
    readyState:1,out:[],send(s){this.out.push(JSON.parse(s))},close(){this.readyState=3},
    serializeAttachment(s){this.state=s},deserializeAttachment(){return this.state}
  }));
  const room=new Match({getWebSockets:()=>entrants});
  const [a,b]=entrants;
  room.roster();
  assert.deepEqual(a.out.at(-1),{type:"roster",host:1,players:[1,2]});
  room.receive(b,'{"type":"start"}');
  assert.equal(b.state.start,0);
  room.receive(a,'{"type":"start"}');
  assert.equal(a.state.start,b.state.start);
  assert.ok(a.state.start>Date.now());
  a.state.start=b.state.start=Date.now()-180000;
  room.receive(a,'{"type":"tick","score":501,"progress":280}');
  assert.equal(b.out.at(-1).score,501);
  assert.equal(b.out.at(-1).type,"tick");
  room.receive(a,'{"type":"finish","run":{}}');
  assert.equal(a.out.at(-1).type,"invalid");
  assert.deepEqual(b.out.at(-1),{type:"unranked",number:1});
  assert.equal(a.state.finished,true);
  const proof=full(game);
  a.state.stamp=0;
  room.receive(a,'{"type":"tick","score":998,"progress":992}');
  room.receive(a,JSON.stringify({type:"finish",run:proof}));
  assert.deepEqual(b.out.at(-1),{type:"unranked",number:1});
  room.receive(b,JSON.stringify({type:"finish",run:proof,score:999999}));
  assert.equal(a.out.at(-1).type,"finish");
  assert.ok(a.out.at(-1).score<999999);
  assert.equal(b.state.finished,true);
  room.expire();
  assert.equal(room.sockets().length,0);
});
