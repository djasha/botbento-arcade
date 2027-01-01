import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { collection, editionCode } from "../src/catalog.js";
import { gameBlob } from "../src/game-file.js";
import { autoScoreEnabled, setAutoScore, submitAutomaticScore } from "../src/online.js";
import { loadRace, raceDocument } from "../src/portable.js";
import { opening, encode } from "../src/lantern/board.js";
import { documentFor } from "../src/lantern/portable.js";
import { serveSite, siteOrigin } from "../worker/site.js";
import { soloBundle } from "../scripts/standalone.mjs";

const template=g=>'<html>🎮<script data-race="'+g.id+'" data-finish="'+editionCode({accent:g.accent,difficulty:"standard"})+'">ok()</script></html>';
const selection={accent:"#AB0088",difficulty:"expert",score:2741234,invite:"PRIVATE",checkpoint:"PERSONAL",target:328942,key:"LOCAL"};
const getHash=s=>createHash("sha256").update(s).digest("hex");

test("the file can encode only an approved race, its colour and its difficulty",()=>{
  assert(collection.some(g=>g.id==="starvault"));
  for(const g of collection){
    const text=template(g);
    const document=raceDocument(text,g.id,selection);
    assert.equal(document,text.replace(/standard-\w{6}/,"expert-ab0088"));
    assert.throws(()=>raceDocument(text,"lantern",selection));
    assert.throws(()=>raceDocument(text,collection.find(game=>game!==g).id,selection));
    assert.throws(()=>raceDocument(text+text,g.id,selection));
    assert.throws(()=>raceDocument(text,g.id,{...selection,difficulty:'expert">'}));
    assert.throws(()=>raceDocument(text,g.id,{...selection,accent:"#777777\n"}));
  }
});

test("offline files export standalone HTML without bulk ZIP archives", async()=>{
  const html=collection.map(game=>raceDocument(template(game),game.id,selection));
  const garden=documentFor({...opening,run:selection},'console.log("garden")'.repeat(6));
  assert.ok(garden.includes('data-puzzle="'+encode(opening)+'"'));
  assert.ok(garden.includes("connect-src 'none'"));
  assert.ok(!garden.includes("PRIVATE"));
  for(const body of [...html,garden]){
    const file=gameBlob(body);
    assert.equal(file.type,"text/html;charset=utf-8");
    assert.equal(await file.text(),body);
  }
});

test("an offline race carries its own world and no other", async()=>{
  // soloBundle asserts the bundled world list. The asset folder is only named by the world itself.
  for(const id of ["wreckforge","frostline","mosslight","crumbcircuit"]){
    const {js,css}=await soloBundle(id,{});
    assert(css.length>1000);
    assert(js.length<2500000);
    assert.equal(js.includes("Paw tap!"),id==="crumbcircuit",id+" should only include its own race physics");
    for(const other of ["ironveil","ironroad","wreckforge","apexgt","blockzero"])
      assert.equal(js.includes("./"+other+"/"),other===id,id+" and "+other);
  }
});

test("automatic score submission posts new personal bests and respects opt-out", async()=>{
  const map=new Map();
  const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  assert.equal(autoScoreEnabled(storage),true);
  let submits=0;
  let posted=false;
  const online={
    canRemove:()=>posted,
    name:()=>"SolarFox",
    async submit(runLog){
      submits++;
      posted=true;
      assert.equal(runLog.id,"run-1");
      return { name:"SolarFox", rows:[{ rank:2, name:"SolarFox", score:2400 }] };
    },
  };
  const first=await submitAutomaticScore({online,storage,log:{id:"run-1"},score:2400,improved:true,race:false});
  assert.equal(submits,1);
  assert.equal(first.rank,2);
  assert.match(first.text,/Leaderboard #2 · SolarFox/);
  const same=await submitAutomaticScore({online,storage,log:{id:"run-2"},score:1200,improved:false,race:false});
  assert.equal(same,null);
  assert.equal(submits,1);
  setAutoScore(storage,false);
  assert.equal(autoScoreEnabled(storage),false);
  const disabled=await submitAutomaticScore({online,storage,log:{id:"run-3"},score:5000,improved:true,race:false});
  assert.equal(disabled,null);
  assert.equal(submits,1);
});

test("exports always load fixed same-site files without credentials and refuse mismatched releases",async()=>{
  const g=collection[0],text=template(g);
  const url="offline/"+g.id+".html";
  const info={url,mode:"solo",mediaType:"text/html",bytes:Buffer.byteLength(text),sha256:getHash(text)};
  const calls=[];
  function load(changes={},body=text,type="text/html; charset=utf-8"){
    return async (path,options)=>{
      assert.equal(options.credentials,"omit");
      assert.equal(options.redirect,"error");
      calls.push(path);
      if(path==="./artifacts/manifest.json")return Response.json({games:[{id:g.id,offline:{...info,...changes}}]});
      assert.equal(path,"./"+url);
      return new Response(body,{headers:{"content-type":type}});
    };
  }
  await assert.rejects(loadRace("../not-a-game",selection,load()));
  assert.equal(calls.length,0);
  assert.equal(await loadRace(g.id,selection,load()),raceDocument(text,g.id,selection));
  assert.deepEqual(calls,["./artifacts/manifest.json","./"+url]);
  for(const bad of [{url:"https://example.test/file"},{mode:"room"},{mediaType:"x"},{bytes:2500000},{bytes:text.length},{sha256:"bad"}])
    await assert.rejects(loadRace(g.id,selection,load(bad)));
  await assert.rejects(loadRace(g.id,selection,load({},text.replace("ok()","no()"))));
  await assert.rejects(loadRace(g.id,selection,load({},text,"text/plain")));
  await assert.rejects(loadRace(g.id,selection,async()=>new Response("missing",{status:404})));
});

test("Worker keeps release HTML byte-for-byte and only serves catalog download names",async()=>{
  const names=new Set([...collection.map(g=>g.id),"lantern"]);
  const upstream="https://djasha.github.io/botbento-arcade/";
  const html="<html>"+upstream+"index.html</html>";
  for(const id of names){
    for(const method of ["GET","HEAD"]){
      const path="offline/"+id+".html";
      const result=await serveSite(new Request(siteOrigin+"/"+path+"?session=test",{method}),names,async(url,init)=>{
        assert.equal(url,upstream+path);
        assert.equal(init.method,method);
        assert.equal(init.headers,undefined);
        return new Response(html,{headers:{"content-type":"text/html; charset=utf-8"}});
      });
      assert.equal(result.status,200);
      assert.equal(result.headers.get("content-disposition"),'attachment; filename="'+id+'.html"');
      assert.equal(result.headers.get("x-robots-tag"),"noindex");
      assert.equal(result.headers.get("access-control-allow-origin"),"*");
      assert.match(result.headers.get("content-security-policy"),/sandbox/);
      assert.equal(await result.text(),method==="GET"?html:"");
    }
  }
  for(const path of ["alien.html","lantern.js","nested/lantern.html","lantern.html.zip","ionwake.htm"]){
    assert.equal((await serveSite(new Request(siteOrigin+"/offline/"+path),names,()=>{throw Error("unexpected load")})).status,404);
  }
  const request=new Request(siteOrigin+"/offline/lantern.html");
  assert.equal((await serveSite(request,names,async()=>new Response(html))).status,502);
  assert.equal((await serveSite(request,names,async()=>new Response(null,{status:404}))).status,404);
});
