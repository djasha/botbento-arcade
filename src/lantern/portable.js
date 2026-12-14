import {encode,decode} from './board.js';

const host='https://arcade.botbento.com/';
export const publicLink=layout=>host+'lantern.html?lantern='+encode(layout);
export const forkLink=layout=>'https://app.botbento.com/projects/arcade-lantern/fork?edition='+encode(layout);
export function readCode(value){
 const text=value.trim();
 if(text.length>300)return null;
 if(text.startsWith('v1-'))return decode(text);
 try{
   const url=new URL(text);
   if(!['https://arcade.botbento.com','https://djasha.github.io'].includes(url.origin))return null;
   return decode(url.searchParams.get('lantern'));
 }catch{return null}
}
export function documentFor(layout,js){
 const code=encode(layout);
 if(typeof js!=='string'||js.length<100||/<\/script[\s>]/i.test(js))throw Error('Incomplete game package');
 // Never include save data, names, prompts or remote scripts in the export.
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><title>Lantern Atlas</title><body><script data-puzzle="'+code+'">'+js+'<'+ '/script></body></html>';
}
export async function download(layout,script) {
 const link=document.createElement('a');
 let source=script.textContent;
 if(script.src){
   const url=new URL(script.src);
   if(url.origin!==location.origin)throw Error('Expected a local build');
   const response=await fetch(url,{credentials:'omit',redirect:'error'});
   if(!response.ok||!response.headers.get('content-type')?.includes('javascript'))throw Error('Game package unavailable');
   source=await response.text();
 }
 const blob=new Blob([documentFor(layout,source)],{type:'text/html;charset=UTF-8'});
 const path=URL.createObjectURL(blob);
 link.href=path;link.download='Lantern-Atlas-'+encode(layout)+'.html';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(path),60000);
}
export function safeStore(){
 try{
   const s=window.localStorage;
   s.setItem('lantern:test','1');s.removeItem('lantern:test');
   return s;
 }catch{return null}
}
export function save(store,k,v){
 try{
    if(!store)return false;
    store.setItem('lantern:'+k,v);
    return true
 }catch{return false}
}
export function get(store,k){
 try{return store?.getItem('lantern:'+k)??null}catch{return null}
}
