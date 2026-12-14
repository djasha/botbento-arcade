import test from "node:test";
import assert from "node:assert/strict";
import {opening, start, spin, grow} from "../src/lantern/board.js";
import {recordBook} from "../src/lantern/records.js";
import {HINT, UNDO} from "../src/lantern/replay.js";
const host="https://arcade.botbento.com";
const solution=[1,4,5,6,7,9,11,15];
function memory(){
  const map=new Map();
  return {setItem:(key,value)=>map.set(key,value),getItem:key=>map.get(key)??null,removeItem:key=>map.delete(key),map};
}
test("continue restores the verified opening history and can undo before scoring",()=>{
 const storage=memory();
 const first=recordBook(storage,host);
 let state=start(opening);
 first.open(opening,state);
 for(const action of solution.slice(0,3)){
   state=spin(opening,state,action);
   first.add(action);
 }
 const next=recordBook(storage,host);
 const history=next.open(opening,state);
 assert.equal(history.length,3);
 assert.deepEqual(history[0].positions,start(opening).positions);
 next.add(UNDO);
 for(const action of solution.slice(2))next.add(action,action===15);
 assert.equal(next.score,2765);
 next.add(UNDO);
 assert.equal(next.score,2765);
 assert.equal(recordBook(storage,host).score,2765);
 assert.equal(next.best.actions.at(-1),15);
});
test("custom gardens, mismatched saves and legacy moves cannot enter the public board",()=>{
 const storage=memory(),book=recordBook(storage,host);
 assert.equal(typeof book.board.socket,"undefined");
 const other=grow(0,5,12);
 book.open(other,start(other));
 assert.equal(book.eligible,false);
 for(const i of solution)book.add(i,i===15);
 assert.equal(book.best,null);
 book.open(opening,start(opening));book.add(1);
 assert.deepEqual(book.open(opening,spin(opening,start(opening),4)),[]);
 for (const i of solution.slice(1))book.add(i,i===15);
 assert.equal(book.score,0);
 book.open(opening,start(opening));
 for(const i of solution)book.add(i,i===15);
 assert.equal(book.score,2800);
 assert(!recordBook(storage,"file://").board);
 assert(!recordBook(storage,"https://example.org").board);
});
test("public leaderboard sends moves only on opt-in, supports removal and leaves local best intact",async t=>{
 const storage=memory(),book=recordBook(storage,host),requests=[];
 t.mock.method(globalThis,"fetch",async(url,o)=>{
   requests.push({url,...o});
   return Response.json(o.method==="DELETE"?{removed:true,rows:[]}:{rows:[{name:"Blue Iris",score:2800,rank:1}],name:"Blue Iris"});
 });
 book.open(opening,start(opening));
 for(const i of solution)book.add(i,i===15);
 assert.equal(requests.length,0);
 assert(!book.board.canRemove());
 await assert.rejects(book.board.submit({v:1,actions:[HINT]}));
 assert.equal(requests.length,0);
 await book.board.read();
 assert(!book.board.canRemove());
 const row=await book.board.submit(book.best);
 assert.equal(row.rows[0].score,2800);
 assert.equal(book.board.name(),"Blue Iris");
 const data=JSON.parse(requests[1].body);
 assert.deepEqual(data.run,{v:1,actions:solution});
 assert.deepEqual(Object.keys(data).sort(),["key","run"]);
 await book.board.remove();
 assert.deepEqual(JSON.parse(requests[2].body),{key:data.key});
 assert(!book.board.canRemove());
 assert.equal(book.score,2800);
 assert.deepEqual(requests.map(r=>r.method),["GET","POST","DELETE"]);
 assert(requests.every(r=>r.url===host+"/v1/board/lantern/standard" && r.credentials==="omit" && r.referrerPolicy==="no-referrer"));
});
