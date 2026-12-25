import css from './play.css?inline';
import {opening,openingTip,worlds,encode,decode,lit,start,spin,readSave,hint,score,grow,join,adjacent,steps} from './board.js';
import {mount} from './scene.js';
import {icon,tile} from './icons.js';
import {chimes} from './sound.js';
import {chatShare,reportPlay} from '../invite.js';
import {recordBook} from './records.js';
import {HINT,UNDO} from './replay.js';
import {get,save,safeStore,readCode,publicLink,download} from './portable.js';
import {designSession,undoLimit} from './design.js';
import {playClock} from '../history.js';
import {createAccount} from '../account.js';
import {createFriends} from '../friends.js';
import {backLink} from '../back.js';
import {createPadMenu,padBadge} from '../gamepad.js';
import {arcadeService} from '../online.js';
import {installErrorBuffer,sanitizeContext} from '../report-ui.js';

const script=document.currentScript;
const party=script.party;
if(party?.signal.aborted)throw new DOMException('Party closed','AbortError');
const frameEvents = new AbortController();
const store=safeStore();
const audio=chimes();
const records=script.dataset.puzzle ? recordBook(store,"","") : recordBook(store,location.origin,import.meta.env.VITE_ARCADE_SERVICE);
// Minutes count while tiles turn, and stop after a minute without a move.
const device=(()=>{try{return localStorage}catch{return null}})();
const clock=script.dataset.puzzle?null:playClock(device,'lantern',{signal:frameEvents.signal});
const friends=script.dataset.puzzle?null:createFriends({storage:device,account:createAccount(device,window,frameEvents.signal),base:arcadeService(location.origin,import.meta.env.VITE_ARCADE_SERVICE)});
const reportService=script.dataset.puzzle?"":arcadeService(location.origin,import.meta.env.VITE_ARCADE_SERVICE);
const readErrors=script.dataset.puzzle?()=>[]:installErrorBuffer(window);
let idle,counted=false;
function moved(){clock?.active(true);clearTimeout(idle);idle=setTimeout(()=>clock?.active(false),60000)}
const requested=script.dataset.puzzle||new URLSearchParams(location.search).get('lantern');
const initial=party?grow(0,4,party.seed):decode(requested)||opening;
const home='https://arcade.botbento.com/';
const style=document.createElement('style');
style.textContent=css+'html[data-input-mode=gamepad] #atlas :focus{outline:3px solid #fff5bb;outline-offset:3px}';
document.head.append(style);
document.title='Lantern Atlas · BotBento Arcade';
document.body.className='atlas';
const small=(id,glyph,label)=>'<button type="button" id="'+id+'" class="la-round" aria-label="'+label+'" title="'+label+'">'+icon(glyph)+'</button>';
const button=(id,glyph,label,cls='')=>'<button type="button" id="'+id+'" class="'+cls+'">'+icon(glyph)+'<span>'+label+'</span></button>';
(party?.root??document.body).innerHTML='<main id="atlas"><canvas id="view" aria-hidden="true"></canvas><div class="la-shade"></div>'+
'<div class="la-top"><a class="la-round" id="la-home" href="'+(script.dataset.puzzle?home:'./games/lantern')+'" aria-label="Back">'+icon("back")+'</a><div class="la-name"><h1>Lantern Atlas</h1><span id="world"></span></div><div class="la-actions">'+small('sound','quiet','Turn sound on')+small('info','info','How to play')+(script.dataset.puzzle?'':small('report','flag','Report an issue'))+button('share','share','Share','la-glass')+'</div></div>'+
'<div class="la-frame" id="stage"></div><div id="tiles" role="group" aria-label="Light puzzle"></div>'+
'<div class="la-meter"><div class="la-count">'+icon("lantern")+'<strong id="count"></strong><span id="all"></span></div><div id="track"></div><div class="la-moves"><strong id="moves"></strong> <span id="noun">moves</span></div></div>'+
'<div id="base"><div id="line" role="status" aria-live="polite"></div><div class="la-bar" id="bar"></div></div>'+
'<div id="notice" role="status" hidden></div><dialog aria-labelledby="question" id="ask"></dialog></main>';
const $=name=>document.getElementById(name);
$('share').setAttribute('aria-label','Share');
const atlas=$('atlas'),grid=$('tiles'),dialog=$('ask'),bar=$('bar'),stage=$('stage');
const savedKey=layout=>'save:'+encode(layout);
const bestKey=layout=>'best:'+encode(layout);
let layout=initial,state=readSave(initial,get(store,savedKey(initial)));
let litNow,editable=false,selected=-1,edits=[],history=[],previous,scene,slot=0,timeout,wonTimeout;
history=records.open(layout,state);
let muted=true;
let design, designState, inChat=false;
let saveWarning=false,pads='';
function notice(value){
 clearTimeout(timeout);$('notice').hidden=false;$('notice').textContent=value;
 timeout=setTimeout(()=>$('notice').hidden=true,2600);
}
function useFlat(){
 scene?.destroy();scene=undefined;
 atlas.classList.add('la-flat');
 $('view').hidden=true;
}
try{scene=mount($('view'),stage,grid)}catch(error){console.warn('Using the flat board',error);useFlat()}
$('view').addEventListener('webglcontextlost',event=>{
 event.preventDefault();useFlat();paint();notice('The puzzle is still playable in 2D.');
});
const count=()=>layout.size**2;
const showCount=n=>n.toLocaleString('en-US');
const win=()=>!editable&&litNow.size===count();
const position=i=>String.fromCharCode(65+i%layout.size)+(1+Math.floor(i/layout.size));
const best=()=>Math.min(5300,Math.max(0,parseInt(get(store,bestKey(layout)),10)||0));
function remember(){
 if(editable)return;
 const saved=save(store,savedKey(layout),JSON.stringify(state));
 if(!saved&&!saveWarning){saveWarning=true;notice('Private storage is unavailable. Keep this page open.')}
}
function changeUrl(){
 if(party||location.protocol==='file:')return;
 const url=new URL(location.href);
 url.searchParams.set('lantern',encode(layout));
 if(url.hash==='#create')url.hash='';
 try{window.history.replaceState(null,'',url)}catch{}
}
function controls(){
 atlas.classList.toggle('editing',editable);
 if(editable){
   bar.innerHTML=small('cancel','close','Return to game')+button('undo','undo','Undo')+button('style','star','Look')+button('random','switch','New')+button('try','play','Play','la-main');
   $('cancel').onclick=cancel;
   $('style').onclick=chooseWorld;
   $('random').onclick=chooseSize;
   $('try').onclick=playDraft;
 }else{
   bar.innerHTML=small('reset','reset','Start again')+button('undo','undo','Undo')+button('hint','hint','Hint')+button('edit','studio','Create','la-main');
   $('reset').onclick=reset;
   $('hint').onclick=()=>win()?results():rotate(hint(layout,state),true);
   if(party)$('edit').hidden=true;
   else $('edit').onclick=begin;
 }
 $('undo').onclick=undo;
}
function loadBoard(){
 clearTimeout(wonTimeout);

 atlas.dataset.world=layout.world;
 $('world').textContent=worlds[layout.world];
 grid.style.setProperty('--size',layout.size);
 if(scene){
   try{scene.load(layout)}catch(error){console.warn('Using the flat board',error);useFlat()}
 }
 slot=0;grid.replaceChildren();
 for(let i=0;i<count();++i){
   const b=document.createElement('button');
   b.type='button'; b.tabIndex=i===0?0:-1;
   b.addEventListener('click',()=>editable?wire(i):rotate(i));
   b.addEventListener('focus',()=>{grid.children[slot].tabIndex=-1;b.tabIndex=0;slot=i});
   grid.append(b);
 }
 paint();
}
function paint(animate=false){
 const masks=editable?layout.solved:state.positions;
 litNow=lit(layout,masks);
 syncPlaying();
 if(scene)scene.update(masks,litNow,animate);
 $('count').textContent=litNow.size;
 $('all').textContent=' / '+count()+' lit';
 $('moves').textContent=editable?layout.size+' × '+layout.size:state.moves;
 $('noun').textContent=editable?'':state.moves===1?'move':'moves';
 $('track').style.setProperty('--progress',100*litNow.size/count()+'%');
 for(const [i,mask] of masks.entries()){
   const b=grid.children[i],spring=i===layout.spring;
   const directions=['north','east','south','west'].filter((_,n)=>mask&steps[n]);
   b.dataset.on=litNow.has(i);
   b.classList.toggle('selected',i===selected);
   b.classList.toggle('near',editable&&selected>=0&&steps.some(d=>adjacent(selected,d,layout.size)===i&&!(layout.solved[selected]&d)));
   b.setAttribute('aria-label',position(i)+(spring?', spring lantern':'')+(litNow.has(i)?', lit':', dark')+', '+directions.join(' and ')+(editable?i===selected?', selected':', select':spring||mask===15?'':', rotate clockwise'));
   if(!scene)b.innerHTML=tile(mask,spring);
 }
 $('undo').disabled=!(editable?edits:history).length;
 if(!editable){
   $('hint').innerHTML=win()?icon('star')+'<span>Score</span>':icon('hint')+'<span>Hint</span>';
   $('reset').disabled=!state.moves;
 }
 const label=win()?'Garden aglow · '+showCount(score(layout,state))+' points':state.moves?'Light all '+count()+' tiles · '+litNow.size+' glowing':openingTip;
 $('line').textContent=editable?(selected<0?'Pick a tile to start a new path.':'Connect '+position(selected)+' to a highlighted neighbour.'):label;
}
function rotate(i,help=false){
 const next=spin(layout,state,i,help);
 if(next===state){
   if(win())results();else notice(i===layout.spring?'The spring stays still. Turn a neighbour.':'All four sides are already open.');
   return;
 }
 const before=litNow.size;
 history.push(state);if(history.length>60)history.shift();
 if(!state.moves){counted=false;clock?.start()}
 moved();
 state=next;paint(true);records.add(help?HINT:i,win());remember();
 const b=grid.children[i];b.classList.remove('helped');void b.offsetWidth;b.classList.add('helped');
 audio.turn(litNow.size-before,layout.world);
 if(win()){
   const points=score(layout,state);
   if(points>best())save(store,bestKey(layout),String(points));
   if(!counted&&clock)friends.share(clock.finish({score:encode(layout)===encode(opening)?points:0}));
   counted=true;clock?.active(false);
   audio.finish(layout.world);
   clearTimeout(wonTimeout);wonTimeout=setTimeout(()=>{if(win()&&!dialog.open)results()},900);
 }
}
function undo(){
 if(editable){
  if(!edits.length)return;
  layout=edits.pop();selected=-1;loadBoard();saveDesign();return;
 }
 if(!history.length)return;
 clearTimeout(wonTimeout);
 // Undo moves the tile back. Keep the cost of any hints already used.
 const old=history.pop();
 state={positions:old.positions,moves:state.moves,hints:state.hints};
 records.add(UNDO);
 paint(true);remember();audio.tap();
}
function ask(title,note,content){
 $('notice').hidden=true;
 dialog.innerHTML='<div class="la-dialog">'+small('close','close','Close')+'<h2 id="question">'+title+'</h2><p>'+note+'</p>'+content+'<div id="response" role="status"></div></div>';
 $('close').onclick=()=>dialog.close();
 if(!dialog.open)dialog.showModal();
 syncPlaying();
 dialog.querySelector('button:not(#close):not([disabled])')?.focus({preventScroll:true});
}
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
function reset(){
 ask('Start again?','Your best score stays on this device. Your current moves will be cleared.',button('again','reset','Restart this puzzle','la-main')+button('stay','back','Keep playing'));
 $('again').onclick=restart;$('stay').onclick=()=>dialog.close();
}
function restart(){
 dialog.close();state=start(layout);history=records.open(layout,state);loadBoard();remember();
}
function results(){
 const points=score(layout,state);
 if(!points)return;
 ask('Garden aglow',state.moves+' moves · '+state.hints+' hints'+(best()?' · Best '+showCount(best()):''),'<div class="la-score">'+icon('star')+showCount(points)+'<small>points</small></div>'+button('another','play','Next garden','la-main')+boardButton()+button('replay','reset','Play again')+button('challenge','share','Share this puzzle'));
 if($('board'))$('board').onclick=leaderboard;
 $('another').onclick=()=>{
   dialog.close();
   const code=encode(layout);
   const seed=[...code].reduce((a,c)=>Math.imul(a^c.charCodeAt(0),16777619),1);
   open(grow((layout.world+1)%3,Math.min(6,layout.size+1),seed));
 };
 $('replay').onclick=restart;$('challenge').onclick=share;
 const board=records.board;
 if(board&&records.eligible&&records.best&&get(store,'lantern:autoScore')!=='off'){
   const status=$('response');
   if(status)status.textContent='Saving score…';
   board.submit(records.best).then(data=>{
     if(!status?.isConnected)return;
     const name=board.name(),own=data.rows.find(row=>row.name===name);
     status.textContent=own?'Leaderboard #'+own.rank+' · '+name:'Score verified · Beat top 50 to rank';
   }).catch(()=>{if(status?.isConnected)status.textContent='Saved on this device.';});
 }
}
function open(next){
 removeEventListener('beforeunload',warnBeforeLeaving);
 design=designState=undefined;
 editable=false;previous=null;selected=-1;edits=[];history=[];
 layout=next;state=readSave(next,get(store,savedKey(next)));
 history=records.open(layout,state);
 changeUrl();controls();loadBoard();remember();
}
function saveDesign(){
 designState=design.write(layout,edits);
 if(pendingDesign())addEventListener('beforeunload',warnBeforeLeaving);
 else removeEventListener('beforeunload',warnBeforeLeaving);
 if(designState==='changed')notice('Another tab saved this garden. Share your version to keep a copy.');
 if(designState==='unavailable')notice('Save a copy with Share before leaving.');
}
function begin(){
 design=designSession(store,layout);designState=undefined;
 const last=design.draft;
 const launch=(next)=>{
   dialog.close();previous={layout,state};editable=true;selected=-1;
   edits=next===last?design.undo.slice():last&&encode(last)!==encode(next)?[last]:[];
   layout=next;controls();loadBoard();
 };
 if(last&&encode(layout)!==encode(last)){
   ask('Which garden?','Your game progress will stay saved.',button('resume','studio','Resume saved design','la-main')+button('current','star','Edit this garden'));
   $('resume').onclick=()=>launch(last);
   $('current').onclick=()=>launch(layout);
 }else{
   launch(last||layout);chooseWorld();
 }
}
function revise(next){
 if(next===layout||encode(next)===encode(layout))return;
 edits.push(layout);if(edits.length>undoLimit)edits.shift();
 layout=next;selected=-1;loadBoard();saveDesign();audio.tap();
}
function wire(i){
 if(selected===i){selected=-1;paint();return}
 if(selected<0){selected=i;paint();audio.tap();return}
 const next=join(layout,selected,i);
 if(layout===next){selected=i;paint();notice('Pick a gold neighbour to connect.');return}
 revise(next);audio.turn(1,layout.world);
}
function chooseWorld(){
 ask('Choose a setting','Your paths stay in place.',[1,0,2].map(i=>
   '<button class="la-swatch" id="world'+i+'"><i data-color="'+i+'"></i><span>'+worlds[i]+(i===1?'<small>Recommended</small>':'')+'</span>'+(layout.world===i?icon('check'):'')+'</button>').join(''));
 worlds.forEach((_,world)=>$('world'+world).onclick=()=>{
   dialog.close();revise({...layout,world});notice('Pick any tile to redirect a path.');
 });
}
function chooseSize(){
 ask('How big is the island?','Grow a fresh puzzle. Undo brings your old paths back.',[4,5,6].map((n,i)=>button('size'+n,'switch',n+' × '+n+' · '+['Gentle · Recommended','Winding','Intricate'][i],n===4?'la-main':'')).join(''));
 for(const n of [4,5,6])$('size'+n).onclick=()=>{
   dialog.close();revise(grow(layout.world,n,crypto.getRandomValues(new Uint32Array(1))[0]));
 };
}
function pendingDesign(){
 return editable&&(designState==='changed'||designState==='unavailable');
}
function leaveDesign(next){
 if(!pendingDesign()){next();return}
 ask('Keep this design?','Your changes are only in this tab. Save a copy before leaving.',button('save-design','save','Keep a copy','la-main')+button('back-to-editor','studio','Keep editing')+button('discard','close','Leave without saving'));
 $('save-design').onclick=share;
 $('back-to-editor').onclick=()=>dialog.close();
 $('discard').onclick=()=>{dialog.close();next()};
}
function cancel(){
 leaveDesign(()=>{
 removeEventListener('beforeunload',warnBeforeLeaving);
 layout=previous.layout;state=previous.state;
 previous=null;selected=-1;editable=false;edits=[];
 if(location.hash==='#create')changeUrl();
 controls();loadBoard();notice(designState==='saved'?'Design saved separately on this device.':'Back to your game.');
 design=designState=undefined;
 });
}
function playDraft(){
 const next=layout;
 if(encode(next)===encode(previous.layout)){cancel();return}
 // The play URL contains the complete design. It can be copied even if
 // this browser could not save the editor draft.
 open(next);
}
function share(){
 const url=publicLink(layout);
 const keep=chat?.canEdit ? button('edition','save','Review in BotBento')
   : !chat && window.top===window ? '<a class="la-source" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/projects/arcade-lantern/fork">Clone the project in BotBento</a><small>Copy the play link into the new chat to keep this puzzle.</small>' : '';
 ask('Share your garden','Everyone starts with the same puzzle. Your progress stays private.',(inChat?button('draft','share','Share in this chat','la-main'):'')+button('copy','link','Copy play link',inChat?'':'la-main')+(navigator.share?button('post','share','Send to a friend'):'')+keep+(window.top===window?button('download','save','Save offline HTML'):'')+'<details><summary>Puzzle code</summary><input id="code" aria-label="Puzzle code" readonly></details>');
 if($('edition'))$('edition').onclick=()=>{
   if(chat?.edition(encode(layout)))dialog.close();
   else $('response').textContent='Return to the original chat or copy the play link.';
 };
 if($('draft'))$('draft').onclick=()=>{
   if(chat?.garden(encode(layout)))dialog.close();
   else $('response').textContent='Return to the original chat or copy the play link.';
 };
 $('code').value=encode(layout);$('code').onclick=e=>e.currentTarget.select();
 $('copy').onclick=async()=>{
   try{await navigator.clipboard.writeText(url);$('response').textContent='Play link copied.'}
   catch{
     const input=document.createElement('input');
     input.readOnly=true;input.value=url;input.setAttribute('aria-label','Play link');$('response').replaceChildren(input);input.select();
   }
 };
 if($('post'))$('post').onclick=async()=>{
   try{await navigator.share({title:'Lantern Atlas',text:'Can you light my garden?',url})}
   catch(e){if(e.name!=='AbortError')$('response').textContent='Use Copy play link to share this board.'}
 };
 const control=$('download');
 if(control){
   const status=$('response');
   control.onclick=async()=>{
     control.disabled=true;
     try{
       await download(layout,script);
       status.textContent='Open the HTML in a browser to play offline.';
     }catch{status.textContent='Could not prepare the file. Reload the game and try again.'}
     finally{control.disabled=false}
   };
 }
}
function boardButton(){
 return records.board && !editable && records.eligible ? button('board','star','Leaderboard') : '';
}
function leaderboard(){
 const board=records.board;
 if(!board || !records.eligible)return;
 const score=records.score;
 ask('Opening garden','Top 50 · Only this garden is ranked. Posting verifies your moves and shows your score with your BotBento @username or a guest nickname.',
   (score?button('postBest','star','Post '+showCount(score)+' points','la-main'):'')+
   '<ol id="ranks" aria-label="Public scores"></ol>'+
   button('removeBest','close','Remove my score')+button('refresh','reset','Refresh'));
 const list=$('ranks'),status=$('response'),post=$('postBest'),remove=$('removeBest'),refresh=$('refresh');
 const buttons=[post,remove,refresh].filter(Boolean);
 remove.hidden=!board.canRemove();
 async function update(method){
  if(buttons.some(b=>b.disabled))return;
  buttons.forEach(b=>b.disabled=true);
  status.textContent=method==='submit'?'Checking moves…':method==='remove'?'Removing…':'Loading scores…';
  try{
   const data=await board[method](records.best);
   const name=board.name(),own=data.rows.find(row=>row.name===name);
   list.replaceChildren();
   for(const row of data.rows){
     const li=document.createElement('li');
     for(const text of [row.rank,row.name+(row.name===name?' · You':''),showCount(row.score)]){
       const column=document.createElement('span');column.textContent=text;li.append(column);
     }
     if(row.name===name)li.className='mine';
     list.append(li);
   }
   if(post)post.hidden=own?.score>=score;
   status.textContent=data.removed?'Removed. Your personal best stays on this device.':own?'You’re #'+own.rank+' as '+name+'.':!data.rows.length?'Be the first to light the garden.':!score?'Complete the opening garden to share your score.':method==='submit'?'Verified. Beat the 50th score to appear here.':'Your best is saved on this device.';
  }catch(e){status.textContent=e.message}
  finally{remove.hidden=!board.canRemove();buttons.forEach(b=>b.disabled=false)}
 }
 if(post)post.onclick=()=>update('submit');
 remove.onclick=()=>update('remove');refresh.onclick=()=>update('read');update('read');
}
function instructions(){
 ask('Follow the light','Rotate tiles clockwise to join the golden paths. The tall spring lantern stays lit. Connect every tile to it. There is no timer.',
 '<p>Hint turns one tile for you. Each hint costs 150 points. Undo keeps the cost of earlier turns.</p>'+
 (pads?'<p>Controller: the left stick moves between tiles, '+padBadge('a',pads)+' turns one, '+padBadge('b',pads)+' goes back and '+padBadge('start',pads)+' opens this page.</p>':'')+
 button('go','play','Back to the board','la-main')+boardButton()+button('import','link','Open a puzzle code')+
 '<a class="la-source" href="https://github.com/djasha/botbento-arcade/tree/main/src/lantern" target="_blank" rel="noopener noreferrer">View source &amp; 3D models</a>');
 if($('board'))$('board').onclick=leaderboard;
 $('go').onclick=()=>dialog.close();
 $('import').onclick=()=>{
   ask('Open a puzzle','Paste a Lantern Atlas code or play link.','<input id="custom" autocomplete="off" spellcheck="false" aria-label="Puzzle code or play link" placeholder="v1-…" maxlength="300">'+button('go','play','Open garden','la-main'));
   $('custom').focus();
   $('custom').onkeydown=e=>{if(e.key==='Enter')$('go').click()};
   $('go').onclick=()=>{
      const next=readCode($('custom').value);
      if(!next){$('response').textContent='Check the code and try again.';return}
      dialog.close();leaveDesign(()=>open(next));
   };
 };
}
$('sound').onclick=()=>{
 muted=!muted;audio.enable(!muted);audio.tap();
 const label=muted?'Turn sound on':'Mute sound';
 $('sound').title=label;$('sound').setAttribute('aria-label',label);
 $('sound').innerHTML=icon(muted?'quiet':'sound');
};
$('info').onclick=instructions;
if($('report'))$('report').onclick=()=>{
 const cats=['bug','graphics','controls','performance','audio','gameplay','idea'];
 ask('Quick report','Tell us what happened in Lantern Atlas. No personal info or puzzle invites are sent.',
  '<label style="display:block;text-align:left;font-size:13px;opacity:.85;margin-bottom:6px">Category<select id="rep-cat" style="width:100%;margin-top:4px;padding:8px;border-radius:10px;background:#0b2336;color:#fff;border:1px solid rgba(255,255,255,.2)">'+cats.map(c=>'<option value="'+c+'">'+c[0].toUpperCase()+c.slice(1)+'</option>').join('')+'</select></label>'+
  '<label style="display:block;text-align:left;font-size:13px;opacity:.85;margin-bottom:8px">Details<textarea id="rep-msg" rows="3" maxlength="1200" placeholder="Describe the issue or idea (8+ chars)…" style="width:100%;margin-top:4px;padding:8px;border-radius:10px;background:#0b2336;color:#fff;border:1px solid rgba(255,255,255,.2);font:inherit"></textarea></label>'+
  button('rep-send','flag','Send report','la-main'));
 $('rep-send').onclick=async()=>{
  const message=($('rep-msg').value||'').trim();
  if(message.length<8){$('response').textContent='Please write at least 8 characters.';return}
  const btn=$('rep-send');btn.disabled=true;$('response').textContent='Sending…';
  try{
   if(!reportService)throw new Error('Offline');
   const context=sanitizeContext({route:location.pathname,viewport:innerWidth+'x'+innerHeight,mode:editable?'create':party?'party':'solo',ua:navigator.userAgent,errors:readErrors()});
   const res=await fetch(reportService+'/v1/reports',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',referrerPolicy:'no-referrer',body:JSON.stringify({game:'lantern',source:'ingame',category:$('rep-cat').value,message,tags:[],context})});
   const data=await res.json().catch(()=>({}));
   if(!res.ok||!data.ok)throw new Error(data.error||'Could not send report');
   dialog.close();notice('Report '+data.id+' sent — thanks!');
  }catch(e){btn.disabled=false;$('response').textContent=e?.message||'Could not send report right now.'}
 };
};
$('share').onclick=share;
const chat = chatShare(window,frameEvents.signal);
let ready=false;
function syncPlaying(){
 if(ready)reportPlay(chat,editable||dialog.open?'menu':win()?'ended':'play',{hidden:document.hidden});
}
if(chat){
 dialog.addEventListener('close',syncPlaying);
 document.addEventListener('visibilitychange',syncPlaying,{signal:frameEvents.signal});
 addEventListener('pageshow',syncPlaying,{signal:frameEvents.signal});
 $('la-home').style.visibility='hidden';
 chat.listen(active=>{inChat=active});
 chat.onVisibility(visible=>{
   syncPlaying();
   scene?.visible(visible);
   audio.enable(visible&&!muted);
 });
 addEventListener('pagehide',e=>{chat.playing(false);if(!e.persisted)frameEvents.abort()},{signal:frameEvents.signal});
}else if(window!==top){$('la-home').target='_blank';$('la-home').rel='noopener noreferrer'}
else if(!script.dataset.puzzle)backLink($('la-home'));
grid.onkeydown=e=>{
 const bit={ArrowLeft:8,ArrowRight:2,ArrowUp:1,ArrowDown:4}[e.key];
 if(!bit)return;
 e.preventDefault();const to=adjacent(slot,bit,layout.size);if(to>=0)grid.children[to].focus({preventScroll:true});
};
document.addEventListener('keydown',e=>{
 if(dialog.open||e.metaKey||e.altKey||e.ctrlKey)return;
 if(e.key==='Escape'&&editable){if(selected!==-1){selected=-1;paint()}else cancel()}
 if(e.key==='z')undo();
 if(e.key==='h'&&!editable&&!e.repeat)$('hint').click();
},{signal:frameEvents.signal});
// Controller: the stick walks the tiles and leaves the board at its edges.
const padSteps={up:1,right:2,down:4,left:8};
createPadMenu({
 root:atlas,signal:frameEvents.signal,
 onFamily(family){pads=family},
 first:()=>grid.children[slot],
 onMove(way,active){
  if(active&&!grid.contains(active)){
   // From the bars, the board is one step up or down.
   if(way!==(bar.contains(active)?'up':'down'))return false;
   grid.children[slot].focus({preventScroll:true,focusVisible:true});return true;
  }
  if(!active)return false;
  const to=adjacent(slot,padSteps[way],layout.size);
  if(to<0){
   const edge=way==='down'?bar:way==='up'?atlas.querySelector('.la-top'):null;
   edge?.querySelector(edge===bar?'button:not(:disabled)':'#info')?.focus({preventScroll:true,focusVisible:true});
  }else grid.children[to].focus({preventScroll:true,focusVisible:true});
  return true;
 },
 onBack(){
  if(!editable){if(party)party.menu();else if(!chat)$('la-home').click();return}
  if(selected>=0){selected=-1;paint()}else cancel();
 },
 onStart(){if(dialog.open)dialog.close();else instructions()},
});
function warnBeforeLeaving(event){
 if(pendingDesign()){event.preventDefault();event.returnValue=true}
}
if(party){
 $('la-home').hidden=true;
 party.signal.addEventListener('abort',()=>{
  clearTimeout(idle);clearTimeout(timeout);clearTimeout(wonTimeout);
  removeEventListener('beforeunload',warnBeforeLeaving);
  frameEvents.abort();scene?.destroy();audio.dispose();style.remove();atlas.remove();
 },{once:true});
}
controls();loadBoard();
if(location.hash==='#create')begin();
else if(requested&&!decode(requested))notice('Unknown puzzle. Opened the first garden instead.');
else if(state.moves)notice(win()?'You already lit this garden.':'Welcome back. Your progress is saved.');
if(party)party.loaded().then(go=>{ if(go&&!party.signal.aborted){ ready=true;syncPlaying(); } });
else {ready=true;syncPlaying();}
