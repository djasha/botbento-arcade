// A single repeatable tile for the swatch and the physical material. Only the
// current weapons allocate full-resolution canvases. The last owner frees both.
import * as THREE from "three";
import { filter } from "./assets.js";

export function drawFinish(canvas, paint, atlas) {
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const {id,tint=[.18,.21,.23],tile}=paint;
  let seed=9127;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const color=tint.map(n=>Math.round(255*Math.pow(n,.55)));
  const tone=v=>"rgb("+color.map(x=>Math.min(255,Math.round(x*v))).join(",")+")";
  const rect=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  const line=(c,w)=>{ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();};
  ctx.save();
  ctx.scale(canvas.width/512,canvas.height/512);
  rect(tone(.9),0,0,512,512);
  if (id==="flag") {
    // Keep the red triangle at the hoist across the side of the receiver.
    for(let y=0;y<512;y+=256) {
      rect("#090b10",0,y,512,86);rect("#f9f8ef",0,y+86,512,85);rect("#008349",0,y+171,512,85);
      ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(172,y+128);ctx.lineTo(0,y+256);ctx.fillStyle="#e11236";ctx.fill();
    }
  } else if (id==="carbon") {
    for (let j=0;j<32;j++) for (let i=0;i<32;i++) {
      ctx.save();ctx.translate(i*16+8,j*16+8);ctx.rotate(((i+j)%4<2?0:Math.PI/2));
      const g=ctx.createLinearGradient(0,-8,0,8);
      g.addColorStop(0,"#11151b");g.addColorStop(.45,"#616972");g.addColorStop(1,"#202934");
      rect(g,-8,-8,16,16);
      for (let k=-7;k<8;k+=3) rect("#0b111999",k,-8,1,16);
      ctx.restore();
    }
  } else if (id==="damascus" || id==="mesa" || id==="tide") {
    for (let y=-100;y<620;y+=5) {
      ctx.beginPath();
      for (let x=0;x<=512;x+=2) {
        const a=x*Math.PI/256,b=y*Math.PI/256;
        ctx.lineTo(x,y+27*Math.sin(a+2*b)+9*Math.cos(3*a-4*b)+4*Math.sin(8*a+Math.cos(3*b)));
      }
      line(tone(.25+random()*1.45),1+random()*4);
    }
  } else if (id==="desert" || id==="urban" || id==="tiger" || id==="terrace") {
    const palette=id==="urban"?["#1b232d","#8f999f","#424e57","#c6cace"]:
      id==="tiger"?["#111719","#ffb652","#302820","#131311"]:["#59422f","#d6b789","#785c42","#f4dcaa"];
    for(let i=0;i<86;i++) {
      const x=random()*512,y=random()*512,c=palette[i%4];
      for(const dx of [0,-512])for(const dy of [0,-512]){
        ctx.save();ctx.translate(x+dx,y+dy);ctx.fillStyle=c;
        if(id==="urban") for(let k=0;k<4;k++)ctx.fillRect(k*20,(i*k%4)*16,48,32);
        else {
          ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(72,15);ctx.lineTo(48,19);
          ctx.lineTo(128,id==="tiger"?32:78);ctx.lineTo(51,42);ctx.lineTo(19,47);ctx.fill();
        }
        ctx.restore();
      }
    }
  } else if (id==="obsidian" || id==="gold") {
    rect(id==="gold"?"#cca03e":"#12131b",0,0,512,512);
    for(let i=-512;i<1024;i+=64) for(const sign of [-1,1]) {
      ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+sign*512,512);
      line("#080810",9);line("#986423",5);line("#ffde88",2);
    }
  } else if (atlas && tile>=4 && tile<=13) {
    const k=atlas.width/4;
    ctx.drawImage(atlas,k*(tile%4+1/24),k*(Math.floor(tile/4)+1/24),k*11/12,k*11/12,0,0,512,512);
  } else {
    const g=ctx.createLinearGradient(0,0,0,512);
    [1,.48,1.45,.81,.38,1].forEach((v,i)=>g.addColorStop(i/5,tone(v)));
    rect(g,0,0,512,512);
    if(id!=="titanium") for(let i=-512;i<512;i+=128) {
      ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+512,512);
      line("#07121a94",44);line(tone(1.6),4);
    }
  }
  const detailed=canvas.width>=512;
  for (let i=0;i<(detailed?3200:140);i++) {
    const x=random()*512,y=random()*512;
    rect(i%2?"#0609181a":"#fff4c816",x,y,random()*60,.56);
    if (i%51===0) {ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+random()*18,y-3);line("#f9f5de80",.65);}
  }
  ctx.restore();
}

const cache=new Map();
export function finishMaps(paint,atlas) {
  if (!paint?.tint || typeof document==="undefined") return null;
  const key=paint.id+!!atlas;
  const hit=cache.get(key);
  if(hit) {hit.refs++;return hit;}
  const make=size=>{const c=document.createElement("canvas");c.width=c.height=size;return c;};
  const tile=make(1024),surface=make(512);
  drawFinish(tile,paint,atlas);
  const ctx=surface.getContext("2d");
  ctx.drawImage(tile,0,0,512,512);
  const image=ctx.getImageData(0,0,512,512), data=image.data;
  // R height for bump mapping, G roughness, B metalness.
  for(let i=0;i<data.length;i+=4) {
    const l=(data[i]*.29+data[i+1]*.59+data[i+2]*.12)/255;
    const metal=paint.id==="obsidian" && l>.48 ? 1 : paint.metal??(paint.id==="carbon"?.42:.15);
    data[i]=72+142*l;
    data[i+1]=Math.max(45,182-70*metal-85*l);
    data[i+2]=Math.min(255,metal*231+l*22);
  }
  ctx.putImageData(image,0,0);
  const ink=new THREE.CanvasTexture(tile),pbr=new THREE.CanvasTexture(surface);
  ink.colorSpace=THREE.SRGBColorSpace;
  for(const t of [ink,pbr]) {t.wrapS=t.wrapT=THREE.RepeatWrapping;filter(t);}
  const maps={ink,pbr,refs:1,dispose(){
    if(--maps.refs) return;
    cache.delete(key);ink.dispose();pbr.dispose();
  }};
  cache.set(key,maps);
  return maps;
}
