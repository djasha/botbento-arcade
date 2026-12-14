import test from 'node:test';
import assert from 'node:assert/strict';
import {opening, grow, encode} from '../src/lantern/board.js';
import {designSession, undoLimit} from '../src/lantern/design.js';
import {get,save} from '../src/lantern/portable.js';
import {chatShare} from '../src/invite.js';

function memory(){
  const data=new Map();
  return {setItem:(key,value)=>data.set(key,value),getItem:key=>data.get(key)??null};
}
const one=grow(0,5,13),two=grow(2,6,23),three=grow(2,4,36);

test("the editor keeps each original garden independent and restores undo after a reload",()=>{
  const store=memory();
  const first=designSession(store,opening);
  const second=designSession(store,one);
  assert.equal(first.draft,null);
  assert.equal(first.write(one,[opening]),'saved');
  assert.equal(second.write(three,[one,two]),'saved');
  assert.deepEqual(designSession(store,opening).draft,one);
  assert.deepEqual(designSession(store,opening).undo,[opening]);
  assert.deepEqual(designSession(store,one).draft,three);
  assert.deepEqual(designSession(store,one).undo,[one,two]);
  assert.equal(designSession(store,two).draft,null);
  assert.equal(first.write(two,Array.from({length:78},()=>one)),'saved');
  assert.equal(designSession(store,opening).undo.length,undoLimit);
});
test("a second editor cannot overwrite an already changed save",()=>{
  const store=memory(),a=designSession(store,one),b=designSession(store,one);
  assert.equal(a.write(two,[one]),'saved');
  assert.equal(b.write(three,[one]),'changed');
  assert.deepEqual(designSession(store,one).draft,two);
  assert.equal(a.write(three,[one,two]),'saved');
  assert.equal(b.write(opening,[one]),'changed');
  assert.deepEqual(designSession(store,one).draft,three);
});
test("the previous global draft remains recoverable without crossing into a shared custom board",()=>{
  const store=memory();
  save(store,'design',encode(two));
  assert.deepEqual(designSession(store,opening).draft,two);
  assert.equal(designSession(store,one).draft,null);
  assert.equal(designSession(store,opening).write(three,[two]),'saved');
  assert.deepEqual(designSession(store,opening).undo,[two]);
  assert.equal(get(store,"design"),encode(two));
});
test("damaged and unavailable storage never reports a saved design",()=>{
  const store=memory();
  for(const payload of ['bad','{}','{"current":"bad code"}',' '.repeat(3200)]){
    save(store,'design:'+encode(one),payload);
    assert.equal(designSession(store,one).draft,null);
  }
  assert.equal(designSession(null,one).write(two,[]),"unavailable");
  assert.equal(designSession({getItem(){throw Error()}},opening).write(one,[]),"unavailable");
});
test("only an active game frame can offer the selected layout to its chat without a name or save",()=>{
  const sent=[],parent={postMessage(data,origin){sent.push({data,origin})}};
  const win=Object.assign(new EventTarget(),{parent,location:{origin:"https://arcade.botbento.com"}});
  const ctl=new AbortController(),bridge=chatShare(win,ctl.signal);
  const code=encode(two);
  const toggle=visible=>win.dispatchEvent(Object.assign(new Event("message"),{
    source:parent,origin:"https://app.botbento.com",data:{type:"botbento.arcade.chat.v1",enabled:true,visible}
  }));
  assert.equal(bridge.garden(code),false);
  toggle(true);
  for(const bad of [code+"#race=123","https://example.com",null,[code],code+"\n"])assert.equal(bridge.garden(bad),false);
  assert.equal(bridge.garden(code),true);
  assert.deepEqual(sent.at(-1),{data:{type:"botbento.arcade.garden.v1",code},origin:"https://app.botbento.com"});
  toggle(false);
  assert.equal(bridge.garden(code),false);
  ctl.abort();
  assert.equal(sent.length,2);
});
