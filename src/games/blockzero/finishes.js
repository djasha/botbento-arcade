// A single repeatable tile for the swatch and the physical material. Only the
// current weapons allocate full-resolution canvases. The last owner frees both.
import * as THREE from "three";
import { filter } from "./assets.js";

// Every finish lives on a 512 unit tile that repeats in both directions. Cloth,
// steel and water are worked out pixel by pixel; jewellery and circuits are drawn
// on top. base is the material and lit the lines that also give light, so one
// drawing serves the swatch, the paint and the emissive map.
const TAU=Math.PI*2;
/** The same numbers on every machine and for every size of canvas. */
function dice(seed) {return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
const bytes=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const blend=(a,b,k)=>"#"+bytes(a).map((v,i)=>Math.round(v+(bytes(b)[i]-v)*k).toString(16).padStart(2,"0")).join("");
/** 256 packed colours from dark to light through evenly spaced stops. */
function ramp(...stops) {
  const list=stops.map(bytes),out=new Int32Array(256);
  for(let i=0;i<256;i++) {
    const a=i/255*(list.length-1),n=Math.min(list.length-2,a|0),k=a-n;
    const [r,g,b]=list[n].map((v,c)=>Math.round(v+(list[n+1][c]-v)*k));
    out[i]=255<<24|b<<16|g<<8|r;
  }
  return out;
}
const pick=(colors,t)=>colors[t>0?t<1?t*255|0:255:0];
const css=(colors,t)=>{const c=pick(colors,t);return "rgb("+(c&255)+","+(c>>8&255)+","+(c>>16&255)+")";};

// Small tables that several finishes share. Each is made on first use and kept.
const tables=new Map();
const once=(key,make)=>tables.get(key) ?? tables.set(key,make()).get(key);
/** -1 to 1 on 256 by 256, repeating: single specks, brushed lines and soft clouds. */
const specks=()=>once("specks",()=>{const random=dice(60013);return Float32Array.from({length:65536},()=>random()*2-1);});
const brush=()=>once("brush",()=>{
  const from=specks(),out=new Float32Array(65536);
  for(let y=0;y<65536;y+=256) {
    let sum=0;
    for(let x=-24;x<24;x++)sum+=from[y+(x&255)];
    for(let x=0;x<256;x++) {sum+=from[y+(x+24&255)]-from[y+(x-24&255)];out[y+x]=Math.max(-1,Math.min(1,sum*.14));}
  }
  return out;
});
const clouds=()=>once("clouds",()=>{
  const from=specks(),out=new Float32Array(65536),soft=t=>t*t*(3-2*t);
  for(const [n,gain] of [[4,.55],[8,.3],[16,.15]])for(let y=0;y<256;y++)for(let x=0;x<256;x++) {
    const u=x*n/256,v=y*n/256,i=u|0,j=v|0,a=soft(u-i),b=soft(v-j),at=(p,q)=>from[(q%n)*256+p%n+n*521];
    out[y*256+x]+=gain*((at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b);
  }
  return out;
});
// Specks and brushed lines are half a unit across; clouds span the whole tile.
const fine=(table,x,y)=>table[(y*2&255)<<8|x*2&255], broad=(table,x,y)=>table[(y/2&255)<<8|x/2&255];
/** A slow field is worked out on a coarse grid and read smoothly in between. */
function slow(key,n,value) {
  const grid=once(key,()=>Float32Array.from({length:n*n},(_,i)=>value(i%n*512/n,Math.floor(i/n)*512/n))),k=n/512,m=n-1;
  return (x,y)=>{
    const u=x*k,v=y*k,i=u|0,j=v|0,a=u-i,b=v-j,p=(j&m)*n,q=(j+1&m)*n,l=i&m,r=i+1&m;
    return (grid[p+l]*(1-a)+grid[p+r]*a)*(1-b)+(grid[q+l]*(1-a)+grid[q+r]*a)*b;
  };
}
/** The short way round the tile. */
const lap=d=>d-512*Math.round(d/512);
/** How far a place is from the border between the cells of points scattered over the tile. */
function cells(key,count,seed) {
  const random=dice(seed),points=Array.from({length:count*count},(_,i)=>[(i%count+.15+random()*.7)*512/count,(Math.floor(i/count)+.15+random()*.7)*512/count]);
  return slow(key,256,(x,y)=>{
    const u=x+11*Math.sin(y*TAU/256)+5*Math.sin(x*TAU/128),v=y+11*Math.sin(x*TAU/256+1)+5*Math.sin(y*TAU/128+2);
    const i=Math.floor(u*count/512)+count,j=Math.floor(v*count/512)+count;
    let a=1e9,b=1e9;
    // Only the nine cells around a place can hold its two nearest points.
    for(let n=0;n<9;n++) {
      const [px,py]=points[(j+(n/3|0)-1)%count*count+(i+n%3-1)%count],p=lap(u-px),q=lap(v-py),d=p*p+q*q;
      if(d<a){b=a;a=d;}else if(d<b)b=d;
    }
    // Rounded at the border itself, where the coarse grid would turn a crease into beads.
    return Math.hypot(Math.sqrt(b)-Math.sqrt(a),3)-3;
  });
}

const GOLD=["#160c02","#a56b14","#efb640","#fff4c4"], SILVER=["#05070b","#4b5560","#b9c4cd","#ffffff"];
/** view says which part of the tile lands where; ink is false for the map of the light. */
function kit(ctx,canvas,view,ink=true) {
  const path=points=>{ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));};
  const stroke=(c,w)=>{ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();};
  const fill=c=>{ctx.fillStyle=c;ctx.fill();};
  const rect=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  const dot=(x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,TAU);};
  const dots=(list,r,d=0)=>{ctx.beginPath();for(const [x,y] of list){ctx.moveTo(x+d+r,y+d);ctx.arc(x+d,y+d,r,0,TAU);}};
  // A coloured line with a white-hot core. In the map of the light the halo stays
  // tight, because the bloom pass adds the real one.
  const neon=(color,core,w)=>{
    for(const [a,k] of ink?[["12",6],["1c",4.2],["3a",2.8],["80",1.7]]:[["10",3.2],["48",1.7]])stroke(color+a,w*k);
    stroke(color,w);stroke(core,w*.42);
  };
  const fade=(...stops)=>{const g=ctx.createLinearGradient(0,0,0,512);stops.forEach((c,i)=>g.addColorStop(i/(stops.length-1),c));rect(g,0,0,512,512);};
  /** Bevelled wire let into a dark groove, lit from the upper left. draw lays the path. */
  const wire=(draw,w,[groove,deep,body,light]=GOLD)=>{
    for(const [d,c,q] of [[.7,groove,w+2.8],[.15,deep,w+.7],[-.15,body,w],[-w*.2,light,w*.36]]) {ctx.save();ctx.translate(d,d);draw();ctx.restore();stroke(c,q);}
  };
  /** The eight-pointed star of two crossed squares. */
  const khatam=(x,y,r)=>path(Array.from({length:17},(_,n)=>{const a=n*TAU/16,q=n%2?r*.765:r;return [x+q*Math.cos(a),y+q*Math.sin(a)];}));
  /** A chased leaf from the origin along x, turned by a: one half in light, one in shade. */
  const leaf=(x,y,a,long,half,[groove,deep,body,light]=GOLD)=>{
    const up=Math.cos(a)*.86-Math.sin(a)*.5>0?-1:1,side=s=>{ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(long*.42,s*half*2,long,0);};
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    const tip=(a,b)=>{const g=ctx.createLinearGradient(0,0,long,0);g.addColorStop(0,a);g.addColorStop(1,b);return g;};
    ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(long*.42,-half*2,long,0);ctx.quadraticCurveTo(long*.42,half*2,0,0);stroke(groove+"59",5);stroke(groove,2.6);fill(tip(blend(deep,body,.55),body));
    side(-up);ctx.lineTo(0,0);fill(tip(deep,blend(deep,body,.5)));side(up);ctx.lineTo(0,0);fill(tip(body+"00",light+"a6"));
    ctx.beginPath();
    for(let k=.22;k<.8;k+=.115)for(const s of [-1,1]) {ctx.moveTo(long*k,0);ctx.quadraticCurveTo(long*(k+.08),s*half*.3,long*(k+.15),s*half*(.84-k*.55));}
    stroke(groove+"99",.75);
    side(up);stroke(light,1.1);path([[2,0],[long*.86,0]]);stroke(groove,1.5);path([[3,up*.9],[long*.8,up*.9]]);stroke(light,.8);
    ctx.restore();
  };
  /** A polished stone in a bezel. */
  const stone=(x,y,r,[rim,body,glow,spark])=>{
    dot(x+.6,y+.7,r+1.6);fill(GOLD[0]);dot(x,y,r+.7);fill(GOLD[2]);dot(x,y,r-.7);fill(rim);dot(x-r*.06,y-r*.08,r*.76);fill(body);
    dot(x+r*.2,y+r*.26,r*.36);fill(glow);dot(x-r*.3,y-r*.34,r*.22);fill(spark);
  };
  /** Gives every pixel of the tile the packed colour that shade returns for its place. */
  const surface=shade=>{
    const {top,sx,sy,wide}=view,w=wide,h=canvas.height,image=ctx.createImageData?.(w,h) ?? ctx.getImageData(0,0,w,h);
    if(!image?.data) return; // A canvas that gives out no pixels still takes the drawn motifs.
    const out=new Int32Array(image.data.buffer);
    for(let j=0,n=0;j<h;j++) {
      const y=(top+(j+.5)/sy)%512;
      for(let i=0;i<w;i++)out[n++]=shade((i+.5)/sx,y);
    }
    ctx.putImageData(image,0,0);
  };
  return {ctx,ink,path,stroke,fill,rect,dot,dots,neon,fade,wire,khatam,leaf,stone,surface};
}
/** Draws again across the edge, so a motif that leaves the tile comes back in. */
const around=(x,y,r,draw)=>{
  for(const dx of [0,-512,512])for(const dy of [0,-512,512])
    if(x+dx>-r && x+dx<512+r && y+dy>-r && y+dy<512+r)draw(x+dx,y+dy);
};
const CYAN=["#12dcff","#e2fdff"], MAGENTA=["#ff2bd1","#ffe4fa"];

// Cloth -----------------------------------------------------------------------
// One stitch on 32 by 32 samples. 0 is the hole beside the thread and 1 the light
// on its crown. The second leg of a cross lies over the first and shades it.
const sampled=(key,value)=>once(key,()=>Float32Array.from({length:1024},(_,i)=>value((i%32+.5)/32,((i>>5)+.5)/32)));
const cross=()=>sampled("cross",(u,v)=>{
  const wide=.19,a=(u-v)*.7071/wide,b=(u+v-1)*.7071/wide,round=s=>Math.sqrt(Math.max(0,1-s*s));
  const ends=at=>.5+.5*Math.min(1,Math.min(at,1-at)*7), ply=(at,s)=>.11*Math.sin((at*5+s*.3)*TAU);
  if(Math.abs(b)<1)return ends((u-v+1)/2)*(.3+.44*round(b)-.24*b+ply((u-v+1)/2,b)*round(b));
  const shadow=Math.min(1,Math.max(0,(Math.abs(b)-1)/(b>0?1.1:.5)));
  if(Math.abs(a)<1)return ends((u+v)/2)*(.28+.46*round(a)+ply((u+v)/2,a)*round(a))*(.4+.6*shadow);
  return .05+.07*shadow;
});
/** Plain weave, n threads to the cell: every thread dives under its neighbour. */
const weave=n=>sampled("weave"+n,(u,v)=>{
  const i=Math.floor(u*n),j=Math.floor(v*n),p=u*n-i,q=v*n-j,over=(i+j)%2,s=(over?q:p)*2-1,at=over?p:q;
  return (.34+.5*Math.sqrt(1-s*s*.96)-.2*s+.07*Math.sin((at*3+s*.3)*TAU))*(.5+.5*Math.min(1,Math.sin(Math.PI*at)*1.7));
});
/** The shadow that a raised stitch throws on bare ground to its right and below. */
const under=(plan,count,i,j,u,v)=>
  (u<.55 && plan[j*count+(i+count-1)%count]?.42+u:1)*(v<.55 && plan[((j+count-1)%count)*count+i]?.42+v:1);
/** chart holds a yarn number for every stitch; 0 leaves the cloth bare. */
function sewn({surface},count,chart,yarns,cloth,{stitch=cross(),linen=weave(2)}={}) {
  const plan=Uint8Array.from({length:count*count},(_,n)=>chart(n%count,Math.floor(n/count))),k=count/512;
  const specked=specks(),cloud=clouds(),brushed=brush();
  surface((x,y)=>{
    const u=x*k,v=y*k,i=u|0,j=v|0,n=j*count+i,c=plan[n],at=((v-j)*32|0)<<5|(u-i)*32;
    // No two stitches took the dye or the light in quite the same way.
    const own=broad(cloud,x,y)*.16;
    if(c)return pick(yarns[c],stitch[at]*(1+own)+specked[n*7&65535]*.055+fine(brushed,x+y,y)*.03);
    return pick(cloth,(linen[at]*(1+own)+specked[n*5&65535]*.05)*under(plan,count,i,j,u-i,v-j));
  });
}
// One repeat of the embroidery is 32 stitches wide: an eight-pointed star in a
// stepped diamond, with cypress tips where four diamonds meet.
function stitch(i,j) {
  const u=Math.abs(i%32-15.5),v=Math.abs(j%32-15.5),d=u+v,far=31-d;
  if(d<2)return 2;
  if(d<11 && Math.abs(u-v)<1.5)return 1;
  if(d<9 && Math.min(u,v)<1)return 3;
  if(d<9)return 0;
  if(d>=13 && d<15)return 2;
  if(d>=16 && d<18)return 1;
  if(far<3)return 2;
  if(far<11 && Math.min(15.5-u,15.5-v)<1.5)return 3;
  if(far>=9 && far<11)return 1;
  return 0;
}
// The chest panel of a thobe, 40 stitches square: an eight-pointed star in rings of
// red, cream and gold, cypress trees between the stars and a banded border.
// 1 red, 2 cream, 3 gold, 4 green.
function panel(i,j) {
  i%=40;j%=40;
  if(j<7) {
    const k=Math.abs((i+2)%8-4),r=Math.abs(j-3);
    return r===3?2:r+k===4||r+k===0?3:r+k===3?2:1;
  }
  const u=Math.abs(i-20),v=Math.abs(j-23),star=Math.min(Math.max(u,v),(u+v)/1.42),tree=20-u,up=39-j;
  if(star<=11.4) {
    if(star>10.2)return 2;
    if(star>7.6)return (u+v)%5===0?3:1;
    if(star>6.5)return 0;
    if(star>5.2)return 3;
    if(star>2.9)return Math.min(u,v)<1?2:1;
    return star>1.9?0:u+v<2?3:2;
  }
  if(up<4)return tree<1?3:0;
  const wide=(30-up)*.3+1;
  return up<30 && tree<wide ? up%7===0?3:tree>wide-1.2?1:4 : tree<1 && up<32?3:0;
}
// Keffiyeh on 128 threads: a fishnet with knots, and a band of olive leaves between
// bold stripes. Two repeats to the tile.
function net(i,j) {
  j%=64;
  if(j<40) {
    const a=(i+j+8+128)%16,b=(i-j+24+128)%16,p=Math.min(a,16-a),q=Math.min(b,16-b);
    return p<1.5 || q<1.5 || p+q<5 || p+q>15?1:0;
  }
  const r=Math.abs(j-51.5);
  if(r>10)return 1;
  if(r>8)return 0;
  if(r>7)return 1;
  return r<1 || r<6.5 && (i+r*1.15+64)%8<4.3-Math.abs(r-3.5)*.35?1:0;
}
// Al-Quds Gold: a band of 36 stitches, where eight-pointed stars stand between slim
// cypresses inside a stepped border. 1 and 2 are the two weights of gold.
function gilt(i,j) {
  const u=Math.abs(i%32-15.5),v=Math.abs(j-17.5),w=15.5-u,star=Math.min(Math.max(u,v),(u+v)/1.42);
  if(v>16)return 1;
  if(v>14)return (i+(j<18?0:2))%4<2?2:0;
  if(star<2.2)return 1;
  if(star<4.2)return 0;
  if(star<10.5)return Math.abs(u-v)<1.5 || Math.min(u,v)<1?1:star>8.8?2:star<6?2:0;
  return w<1 && v<12?1:w<4.4-v*.3 && (v+.5)%3>1 || w<2 && v>9 && v<11?2:0;
}

// Steel -----------------------------------------------------------------------
/** Forged layers: where a pixel lies in the folded billet, and how the fold faces the light. */
function billet(seed,{knots,size,lift,round=1.4,sway=1,lapped,etched}) {
  const random=dice(seed),eyes=Array.from({length:knots},()=>{const r=size[0]+random()*size[1];return [random()*512,random()*512,r,(random()<.4?-1:1)*r*(1+random())*lift];});
  const bend=(x,y)=>{
    const a=x*TAU/512,b=y*TAU/512;
    let h=sway*(22*Math.sin(a+b+seed)+10*Math.sin(2*a-b)+5*Math.cos(3*a+2*b));
    for(const [ex,ey,r,up] of eyes) {const u=lap(x-ex),v=lap(y-ey),d=(u*u/round+v*v*round)/(r*r);if(d<9)h+=up*Math.exp(-d);}
    return h;
  };
  // Lapped steel and etched steel take turns, in several alloys. Each lapped layer has
  // a lit edge and each etched one starts in the shadow of the layer above it.
  const layers=once("layers"+seed,()=>{
    const out=new Float32Array(2048),wide=[];
    let sum=0;
    while(sum<512 || wide.length%2) {const [least,more]=wide.length%2?etched:lapped;wide.push(least+random()*random()*more*1.8);sum+=wide.at(-1);}
    for(let n=0,from=0;n<wide.length;n++) {
      // The stack is pressed to fit the tile, so the last layer meets the first.
      const long=wide[n]*512/sum,tone=n%2?.07+random()*.2:[.38,.55,.76][random()*3|0]+random()*.1;
      for(let at=Math.ceil(from*4);at<(from+long)*4 && at<2048;at++) {
        const k=at/4-from,left=long-k;
        out[at]=n%2?tone*Math.min(1,.2+k*.55):k<.75?Math.min(.98,tone+.3):tone+.12*Math.sin(k/long*Math.PI)-(left<.8?.2:0);
      }
      from+=long;
    }
    return out;
  });
  return {depth:slow("bend"+seed,256,bend),facing:slow("facing"+seed,64,(x,y)=>(bend(x+5,y)-bend(x-5,y))*.07+(bend(x,y+5)-bend(x,y-5))*.035),layers};
}

/** An olive branch that sways along x: leaves in pairs, and a fruit for every fourth. */
function branch({path,wire,leaf,stone},{row,turn,sway,long,half,every=32,fruit,jewel}) {
  const stem=x=>row+sway*Math.sin(x*TAU/256+turn),line=[];
  for(let x=-16;x<=528;x+=8)line.push([x,stem(x)]);
  wire(()=>path(line),2.6);
  for(let n=0;n<512/every;n++)for(const dx of [0,-512,512]) {
    const x=n*every,y=stem(x),s=n%2?1:-1,a=Math.atan(sway*TAU/256*Math.cos(x*TAU/256+turn))+s*.72;
    if(x+dx<-long-12 || x+dx>524+long)continue;
    if(n%4===1) {
      wire(()=>path([[x+dx,y],[x+dx+13*Math.cos(a),y+13*Math.sin(a)]]),1.5);
      stone(x+dx+19*Math.cos(a),y+19*Math.sin(a),fruit,jewel);
    } else leaf(x+dx,y,a,long-(n%3)*4,half);
  }
}
// Characters that read the same from both sides of the gun: sun, middle, cart,
// king and field. Each is a list of strokes on a 6 by 6 grid.
const glyphs=[
  [[1,0,5,0,5,6,1,6,1,0],[1,3,5,3]],
  [[.5,1.5,5.5,1.5,5.5,4.5,.5,4.5,.5,1.5],[3,0,3,6]],
  [[.5,1,5.5,1],[1,2,5,2,5,4,1,4,1,2],[1,3,5,3],[.5,5,5.5,5],[3,0,3,6]],
  [[.5,.5,5.5,.5],[1,3,5,3],[.5,5.5,5.5,5.5],[3,.5,3,5.5]],
  [[.5,.5,5.5,.5,5.5,5.5,.5,5.5,.5,.5],[.5,3,5.5,3],[3,.5,3,5.5]],
];
const JADE=["#02170f","#0a6b43","#35c98a","#f2fff8"];
/** Brushed, dyed metal with flakes that catch the light, cut by polished chamfers. */
const anodized=colors=>({
  strip:[96,96], rough:[.5,.3,.26,.12], relief:.5,
  base({surface}) {
    const dye=ramp(...colors),brushed=brush(),specked=specks(),cloud=clouds();
    surface((x,y)=>{
      const d=(x+y)%128,wave=Math.sin((x-y)*TAU/512),flake=fine(specked,x,y);
      // Two chamfers frame a darker, finely hatched band.
      let t=.44+.13*wave+.2*broad(cloud,x,y)+.1*fine(brushed,x,y)+.07*fine(brushed,x+90,y*.5);
      if(d<40) t=t*.5-.03+((x-y+512)%4<2?.035:0);
      const edge=Math.min(Math.abs(d-1.5),Math.abs(d-40));
      if(edge<1.4) t=.97-edge*.12; else if(edge<3.2) t=.06;
      else if(Math.abs(d-50)<.9) t=.78;
      else if(flake>.965) t+=.34;
      return pick(dye,t);
    });
  },
});
// strip is the part of the tile that a wide swatch shows: where it starts and how
// tall it is. rough holds the roughness of the ground from dark to light, then that
// of bare metal. relief is how far the paint stands up, metal replaces the metalness
// of the ground, wear the share of fine scuffs, and quiet says that base already
// holds the lit lines.
const patterns={
  cyber_pulse:{
    strip:[8,112], rough:[.52,.24,.3,.2], wear:.25,
    base({surface,path,stroke,dots,fill,rect}) {
      // Hex cells are milled into carbon; each has a lit and a shaded chamfer.
      const shell=ramp("#04060b","#0c131f","#1a2738","#33475f","#7f9fbd"),cloud=clouds(),high=512/18;
      surface((x,y)=>{
        const r=Math.floor(y/high),odd=r&1;
        let best=1e9,u=0,v=0;
        for(const [cx,cy] of [[Math.floor((x-odd*16)/32+.5)*32+odd*16,(r+.5)*high],[Math.floor((x-(1-odd)*16)/32+.5)*32+(1-odd)*16,(r+(y/high-r<.5?-.5:1.5))*high]]) {
          const p=x-cx,q=y-cy,d=p*p+q*q;if(d<best){best=d;u=p;v=q;}
        }
        const edge=16-Math.max(Math.abs(u),Math.abs(u)*.5+Math.abs(v)*.9),twill=(x+(y>>1)*2&7)<4;
        if(edge<1.3)return pick(shell,.02);
        if(edge<3)return pick(shell,u+v*1.5<0?.66:.16);
        return pick(shell,.27+(twill?.07:-.03)+.16*broad(cloud,x,y)-(u+v)*.004);
      });
      // Under the live lines run the finer traces of the board, with their vias.
      const random=dice(811),pads=[];
      for(const c of ["#1f7f93","#7d3a8c","#2b5f7d"]) for(let n=0;n<9;n++) {
        let x=Math.floor(random()*32)*16,y=Math.floor(random()*16)*32+8;
        const line=[[x,y]];
        for(let k=0;k<4;k++) {const s=random()<.5?-8:8;x+=24+Math.floor(random()*4)*12;line.push([x,y]);x+=8;y+=s;line.push([x,y]);}
        for(const dx of [0,-512])for(const dy of [0,-512,512]) {
          const moved=line.map(([a,b])=>[a+dx,b+dy]);
          path(moved);stroke("#020308c0",2.6);path(moved);stroke(c,1.1);pads.push(moved[0],moved[8]);
        }
      }
      dots(pads,2.6);fill("#05070c");dots(pads,1.9);fill("#c08a3e");dots(pads,.8);fill("#05070c");
      // Two flat-pack chips to a row of lanes.
      for(let y=0;y<512;y+=128)for(const [dx,dy] of [[48,42],[300,106]]) {
        const x=(y*1.5+dx)%448,t=(y+dy)%480;
        for(let k=0;k<7;k++) {rect("#a9b7c4",x+2+k*5.4,t-2.6,2.2,18.4);}
        rect("#020305",x-1,t-.5,41,14);rect("#172131",x,t,39,12);rect("#4f6a86",x,t,39,1.1);rect("#12dcff",x+4,t+4.4,2.6,2.6);
      }
    },
    lit({path,neon,dot,fill}) {
      for(let k=0;k<8;k++) {
        const y=32+k*64,[c,core]=k%2?MAGENTA:CYAN,x=k*192%512,up=k%4<2?-24:24;
        // The trunk line steps to another lane and back; a branch ends in a pad.
        const trunk=[[0,y],[96,y],[96+Math.abs(up),y+up],[232,y+up],[232+Math.abs(up),y],[512,y]];
        for(const dx of [x,x-512]) {
          path(trunk.map(([a,b])=>[a+dx,b]));neon(c,core,4);
          path([[104+dx,y+up*.2],[124+dx,y+up*.72],[228+dx,y+up*.72]]);neon(c,core,1.3);
          path([[320+dx,y],[340+dx,y+20],[430+dx,y+20]]);neon(c,core,2.4);
          path([[128+dx,y-up*.2],[208+dx,y-up*.2]]);neon(c,core,1.8);
          for(const [px,py,r] of [[437,y+20,7],[121,y-up*.2,5],[215,y-up*.2,5]]) {dot(px+dx,py,r);neon(c,core,2.2);dot(px+dx,py,1.6);fill(core);}
          dot(288+dx,y,6);fill(c);dot(288+dx,y,4);fill("#ffffff");
        }
      }
    },
  },
  chrome_carbon:{
    base({ctx,path,fill,stroke}) {
      for(let j=0;j<=16;j++)for(let i=0;i<=16;i++) {
        if((i+j)%2)continue;
        const x=i*32,y=j*32,warp=i%2,g=warp?ctx.createLinearGradient(x-16,y-16,x+16,y+16):ctx.createLinearGradient(x-16,y+16,x+16,y-16);
        g.addColorStop(0,"#07090c");g.addColorStop(.5,warp?"#59616b":"#343b45");g.addColorStop(1,"#0a0c10");
        path([[x,y-32],[x+32,y],[x,y+32],[x-32,y]]);fill(g);
        // Threads run along the strand.
        for(let k=-24;k<=24;k+=8) {
          const a=k/2,s=warp?1:-1;
          path([[x+a-16,y-s*a-s*16],[x+a+16,y-s*a+s*16]]);stroke("#0000003d",1.5);
        }
      }
      const ramp=["#0c0f14","#67727f","#f7fbff","#cfd8e2","#8d99a8","#2a323d","#eef4fa","#ffffff","#8a95a3","#0c0f14"];
      for(const [row,turn] of [[64,0],[320,2.4]])for(let k=-24;k<=24;k++) {
        const pts=[];
        for(let x=0;x<=512;x+=8) {
          const a=x*TAU/512+turn,w=.72+.28*Math.sin(2*a);
          pts.push([x,row+22*Math.sin(a)+7*Math.sin(3*a)+k*w]);
        }
        path(pts);stroke(ramp[Math.min(9,Math.floor((k+24)/49*10))],1.7);
      }
    },
  },
  crimson_circuit:{
    base({rect,path,fill,stroke}) {
      rect("#0d0d10",0,0,512,512);
      for(let y=0;y<512;y+=128)for(let x=-128;x<512;x+=128) {
        path([[x,y],[x+128,y],[x+192,y+64],[x+128,y+128],[x,y+128],[x+64,y+64]]);
        fill((x/128+y/128)%2?"#17171b":"#101013");stroke("#2b2a2f",1.6);
      }
    },
    lit({path,neon,rect}) {
      const red=["#ff1f2d","#ffd9c4"],amber=["#ff9417","#fff1cf"];
      for(let k=0;k<4;k++) {
        const y=k*128,s=k%2*256;
        for(const dx of [s,s-512]) {
          path([[dx,y+28],[dx+116,y+28],[dx+152,y+64],[dx+116,y+100],[dx+40,y+100]]);neon(...red,4.4);
          path([[dx+176,y+28],[dx+212,y+64],[dx+176,y+100]]);neon(...red,4.4);
          path([[dx+226,y+38],[dx+252,y+64],[dx+226,y+90]]);neon(...amber,3);
          path([[dx+252,y+64],[dx+392,y+64],[dx+428,y+28],[dx+512,y+28]]);neon(...red,2.6);
          path([[dx+300,y+92],[dx+384,y+92]]);neon(...amber,2.6);
          for(let n=0;n<5;n++)rect(n<3?"#ff9417":"#ff1f2d",dx+440+n*13,y+84,7,16);
        }
      }
    },
  },
  midnight_tatreez:{
    strip:[64,128], rough:[.86,.6,.3,.2], relief:1, wear:0,
    base(tools) {
      sewn(tools,64,stitch,[,ramp("#09060f","#5c0718","#c8102c","#ff5a63","#ffc9c4"),ramp("#09060f","#7a4a0c","#e8a82f","#ffd978","#fff8dc"),ramp("#09060f","#04472c","#0c9c5c","#4be39b","#dcffec")],
        ramp("#04040b","#0c0b1c","#1b1934","#39365f"));
    },
    lit({ctx,ink,stroke}) {
      // Only the crown of each thread glows; the paint keeps its shaded sides.
      const colors=["","#e3122f","#ffb52e","#10b56b"],shine=["","#ff8d8f","#fff0b8","#8df5bf"];
      for(let c=1;c<4;c++) {
        ctx.beginPath();
        for(let j=0;j<64;j++)for(let i=0;i<64;i++)if(stitch(i,j)===c) {
          const x=i*8,y=j*8;
          ctx.moveTo(x+6.5,y+1.2);ctx.lineTo(x+1.2,y+6.5);
          if(!ink) {ctx.moveTo(x+1.4,y+1.4);ctx.lineTo(x+6.6,y+6.6);}
        }
        if(!ink)stroke(colors[c],2.4);
        stroke(shine[c]+(ink?"66":""),ink?.6:.8);
      }
    },
  },
  sakura_glitch:{
    strip:[8,112], rough:[.46,.2,.3,.2], metal:.5, wear:.2,
    base({ctx,ink,surface,rect,path,fill,stroke,dot}) {
      // Violet black panels over a fine carbon ground, warmed by a slow magenta swell.
      const night=ramp("#05020b","#150722","#36104e","#7a1473","#d61f93"),cloud=clouds();
      surface((x,y)=>{
        const u=x%64,v=y%32,twill=(x+(y>>1)*2&7)<4?.05:0,swell=.5-.5*Math.cos(y*TAU/256);
        let t=.2+.5*swell*swell+.22*broad(cloud,x,y)+twill*(.6+swell);
        if(u<1 || v<1)t+=.13; else if(u>62.8 || v>30.8)t=.01;
        return pick(night,y%4<1.3?t*.62:t);
      });
      const random=dice(77);
      // Blossoms are cut into strips, and every strip has slipped sideways.
      for(const [x,y,r] of [[92,66,54],[352,52,44],[222,196,60],[468,232,50],[86,338,50],[338,380,64],[212,474,42]]) for(let k=-r;k<r;k+=12) {
        const slip=random()<.45?(random()-.5)*46:0;
        around(x,y,r+34,(cx,cy)=>{
          ctx.save();ctx.beginPath();ctx.rect(cx-r-40,cy+k,2*r+80,slip?10:12);ctx.clip();
          for(const [dx,c] of [[-5,"#10d8ff"],[5,"#ff0fa8"],[0,""]])for(let n=0;n<5;n++) {
            const a=n*TAU/5-TAU/4,px=cx+dx+slip,at=(q,t)=>[px+r*q*Math.cos(a+t),cy+r*q*Math.sin(a+t)];
            path([at(.12,0),at(.55,-.5),at(.86,-.36),at(.97,-.14),at(.84,0),at(.97,.14),at(.86,.36),at(.55,.5),at(.12,0)]);
            if(c) {fill(c);continue;}
            const g=ctx.createLinearGradient(px,cy,...at(.95,0));
            g.addColorStop(0,"#8d0f6a");g.addColorStop(.42,"#f04fae");g.addColorStop(1,"#ffe9f5");fill(g);
            // Half of each petal turns from the light; stamens are cut into it.
            path([at(.12,0),at(.84,0),at(.97,.14),at(.86,.36),at(.55,.5)]);fill("#9a1c7a4d");
            path([at(.16,0),at(.72,0)]);stroke("#7c0c5cb0",1.2);
            for(const t of [-.22,.22]) {path([at(.2,t),at(.5,t*.8)]);stroke("#fff4c8d0",.9);dot(...at(.53,t*.8),1.5);fill("#ffe27a");}
          }
          ctx.restore();
        });
      }
      for(let y=0;y<512;y+=4)rect("#0a001626",0,y,512,1.3);
      if(ink) for(let i=0;i<26;i++) {
        // Blocks of the picture that were left behind.
        const x=random()*512,y=Math.floor(random()*64)*8,w=6+random()*26;
        around(x,y,34,(cx,cy)=>rect(i%3?"#12dcff38":"#ff2bd14d",cx,cy,w,i%2?7:3.4));
      }
    },
    lit({path,neon,rect}) {
      const random=dice(4021);
      for(let i=0;i<40;i++) {
        const y=Math.floor(random()*64)*8+1,x=random()*512,w=20+random()*110,h=random()<.25?6:3;
        around(x+w/2,y,w/2+12,(cx,cy)=>{
          rect("#14e4ff",cx-w/2-6,cy+2,w,h);rect("#ff22c4",cx-w/2+6,cy+2+h*.62,w,h);rect("#ffffff",cx-w/2+6,cy+2+h*.5,w-12,h*.5);
        });
      }
      // The rim of every blossom is a lit tube.
      for(const [x,y,r,c] of [[222,196,60,MAGENTA],[338,380,64,CYAN],[92,66,54,CYAN]])around(x,y,r+8,(cx,cy)=>{
        for(let n=0;n<5;n++) {
          const a=n*TAU/5-TAU/4,at=(q,t)=>[cx+r*q*Math.cos(a+t),cy+r*q*Math.sin(a+t)];
          path([at(.6,-.5),at(.88,-.36),at(1,-.14),at(.87,0),at(1,.14),at(.88,.36),at(.6,.5)]);neon(...c,1.7);
        }
      });
    },
  },
  arctic_frost:{
    strip:[32,128], rough:[.16,.34,.3,.2], metal:.12, relief:.9, wear:.12,
    base({ctx,path,fill,stroke,dots}) {
      const N=8,random=dice(311),grid=Array.from({length:N*N},()=>[random()*42-21,random()*42-21,random(),random()]);
      const cell=(i,j)=>grid[(j+N)%N*N+(i+N)%N],at=(i,j)=>{const g=cell(i,j);return [i*64+g[0],j*64+g[1],g[3]*58];};
      const ice=ramp("#03223f","#0a4f7d","#1f86b8","#68c3e6","#c2ecfa","#ffffff");
      const away=([x,y],[cx,cy],k)=>[cx+(x-cx)*k,cy+(y-cy)*k];
      // One cell beyond the tile on every side closes the seam.
      for(let j=-1;j<=N;j++)for(let i=-1;i<=N;i++) {
        const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1),seed=cell(i,j)[2];
        for(const [n,tri] of [[a,b,c],[a,c,d]].entries()) {
          // Every facet is a plane through its corners, and takes the light as one.
          const [p,q,r]=tri,ux=q[0]-p[0],uy=q[1]-p[1],uz=q[2]-p[2],vx=r[0]-p[0],vy=r[1]-p[1],vz=r[2]-p[2];
          const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=Math.abs(ux*vy-uy*vx),size=Math.hypot(nx,ny,nz);
          const light=Math.min(.98,Math.max(.05,.54+(-nx*.55-ny*.7)/size*.86+((seed*7+n*.37)%1-.5)*.34)),m=[(p[0]+q[0]+r[0])/3,(p[1]+q[1]+r[1])/3];
          const shade=ctx.createLinearGradient(p[0],p[1],(q[0]+r[0])/2,(q[1]+r[1])/2);
          shade.addColorStop(0,css(ice,light+.2));shade.addColorStop(.55,css(ice,light));shade.addColorStop(1,css(ice,light-.24));
          path([p,q,r,p]);fill(shade);
          // The step cut under the surface: three inner planes, each bent its own way.
          const inner=tri.map(v=>away(v,m,.56));
          for(let k=0;k<3;k++) {
            const s=inner[k],e=inner[(k+1)%3],tilt=(e[0]-s[0])*.7-(e[1]-s[1])*.7;
            path([m,s,e,m]);fill(tilt>0?"#ffffff"+(k?"4d":"66"):"#04345a"+(k?"59":"40"));
          }
          path([...inner,inner[0]]);stroke("#eafaff73",.8);
          for(let k=0;k<3;k++) {path([tri[k],inner[k]]);stroke("#ffffff38",.8);}
          // A hairline crack and the needles of frost that grew from it.
          if(seed*9%1>.5) {
            const e=away(r,m,.9),w=[m[0]-e[0],m[1]-e[1]];
            path([e,[e[0]+w[0]*.5+4,e[1]+w[1]*.5-3],[e[0]+w[0],e[1]+w[1]]]);stroke("#ffffffb8",.8);
            for(let k=1;k<6;k++) {const s=k%2?1:-1,x=e[0]+w[0]*k/6,y=e[1]+w[1]*k/6;path([[x,y],[x-w[1]*.16*s+w[0]*.12,y+w[0]*.16*s+w[1]*.12]]);stroke("#ffffff8c",.7);}
          }
          ctx.save();ctx.translate(.9,1);path([p,q,r,p]);ctx.restore();stroke("#02203c8c",2.2);
          // Only the corners that face the light shine.
          path([p,q,r,p]);stroke("#e2f6ff99",.9);if(light>.5) {path([r,p,q]);stroke("#ffffff",1.3);}
        }
      }
      // Air trapped deep in the ice.
      const air=[];
      for(let k=0;k<90;k++)air.push([3+random()*506,3+random()*506]);
      dots(air,1.5);fill("#06375c80");dots(air,1,-.3);fill("#ffffffd9");
    },
  },
  damascus_obsidian:{
    strip:[84,112], rough:[.5,.2,.3,.2], relief:1, metal:.62, wear:.2,
    base({surface,path,stroke}) {
      const {depth,facing,layers}=billet(907,{knots:14,size:[18,30],lift:.86,round:1.7,lapped:[2,5],etched:[1.6,2.8]}),brushed=brush(),specked=specks(),vein=ramp(...GOLD,"#fffdf0");
      // Oxide colours the steel: blue where the fold turns away, violet silver where it faces the light.
      const steel=Array.from({length:8},(_,k)=>ramp(blend("#01020a","#04030f",k/7),blend("#0a1030","#150f36",k/7),blend("#182858","#2c2a66",k/7),blend("#4c66a2","#7478bc",k/7),blend("#b0c8f8","#d4d6ff",k/7),"#ffffff"));
      surface((x,y)=>{
        const at=(y+depth(x,y)+1024)%512,turn=facing(x,y),gold=Math.min(Math.abs(at-118),Math.abs(at-371)),grain=fine(brushed,x,y);
        // Gold was poured into two of the folds, as in a mended bowl.
        if(gold<2.6)return pick(vein,.76+(at>118 && at<130 || at>371?-.12:.14)*gold+.05*grain);
        if(gold<4.4)return pick(vein,.03);
        const tone=layers[at*4|0];
        return pick(steel[Math.max(0,Math.min(7,3.5+turn*5.5|0))],tone*(.74+.46*Math.max(-.5,Math.min(.7,turn)))+grain*.045+(tone<.3?fine(specked,x,y)*.035:0));
      });
      // Hairlines of gold ran on along the grain.
      const random=dice(4410);
      for(let n=0;n<12;n++) {
        let x=random()*512,y=random()*512;
        const line=[[x,y]],drift=(random()-.5)*.5;
        for(let k=0;k<12;k++) {
          const u=(x+1024)%512,v=(y+1024)%512,rise=Math.max(.35,1+(depth(u,v+2)-depth(u,v))/2);
          x+=5;y+=Math.max(-7,Math.min(7,-(depth(u+2,v)-depth(u,v))*2.5/rise+drift));line.push([x,y]);
        }
        around(line[0][0],line[0][1],110,(cx,cy)=>{
          const moved=line.map(([a,b])=>[cx+a-line[0][0],cy+b-line[0][1]]);
          path(moved);stroke("#050308",2.2);path(moved);stroke("#c9963a",1.1);path(moved);stroke("#ffe7a8",.4);
        });
      }
    },
  },
  damascus:{
    strip:[200,96], rough:[.62,.15,.3,.2], relief:1, wear:.3,
    base({surface}) {
      const {depth,facing,layers}=billet(331,{knots:22,size:[16,20],lift:1.2,round:1.15,sway:.7,lapped:[2.5,6],etched:[1.7,2.8]}),brushed=brush(),specked=specks();
      const steel=Array.from({length:6},(_,k)=>ramp(blend("#080b11","#0c0f14",k/5),blend("#1f2c3c","#2c343d",k/5),blend("#526a84","#717c88",k/5),blend("#a6bdd4","#c9d1d8",k/5),"#f0f8ff","#ffffff"));
      surface((x,y)=>{
        const at=(y+depth(x,y)+1024)%512,turn=facing(x,y),tone=layers[at*4|0];
        // The acid bit deep and left the dark layers pitted; the bright ones were lapped along the blade.
        return pick(steel[Math.max(0,Math.min(5,2.5+turn*4|0))],tone*(.84+.4*Math.max(-.7,Math.min(.7,turn)))+(tone<.3?fine(specked,x,y)*.06:fine(brushed,x,y)*.07));
      });
    },
  },
  mesa:{
    strip:[120,128], rough:[.92,.62,.3,.2], relief:1, wear:.35,
    base({surface}) {
      // Sandstone weathered into terraces, as on a contour map: every step is lit on the
      // side that faces the sun and shaded on the other.
      const random=dice(1207),hills=Array.from({length:16},()=>[random()*512,random()*512,44+random()*52,(random()<.4?-1:1)*(2+random()*2.6)]);
      const rise=(x,y)=>hills.reduce((h,[hx,hy,r,up])=>{const u=lap(x-hx),v=lap(y-hy);return h+up*Math.exp(-(u*u*.6+v*v*1.5)/(r*r));},6+.9*Math.sin((x+2*y)*TAU/512));
      const height=slow("mesa",128,rise),sun=slow("mesa sun",64,(x,y)=>rise(x+2,y+2)-rise(x-2,y-2)),steep=slow("mesa steep",64,(x,y)=>Math.hypot(rise(x+1,y)-rise(x-1,y),rise(x,y+1)-rise(x,y-1))/2+.004);
      const specked=specks(),cloud=clouds(),stone=ramp("#4a2f1d","#85583a","#b38a63","#d2b08a","#ead2ae","#fff4e0");
      surface((x,y)=>{
        const h=height(x,y),n=Math.floor(h),slope=steep(x,y),far=(h-n)/slope,lit=Math.max(-1,Math.min(1,sun(x,y)/slope/5));
        let t=.3+((n%5+5)%5)*.105+(h-n)*.06+fine(specked,x,y)*.07+broad(cloud,x*4%512,y*4%512)*.1;
        if(far<1.6)t=.5+.46*lit; else if(far<6)t+=(lit*.12-.07)*(6-far)/4.4;
        return pick(stone,t);
      });
    },
  },
  titanium:{
    strip:[196,96], rough:[.46,.24,.3,.2], relief:.5, wear:.5,
    base({surface,path,wire}) {
      const brushed=brush(),specked=specks(),cloud=clouds();
      // Smoke and heat tint the metal: bronze, steel, then violet blue.
      const metal=[["#120f0e","#4b433e","#94877c","#d9cfc4"],["#0f1114","#434951","#8b929c","#d6dce4"],["#0f0f18","#403f58","#8482a2","#d3d2ec"]];
      const tints=Array.from({length:9},(_,k)=>{const a=metal[k>>2],b=metal[Math.min(2,(k>>2)+1)];return ramp(...a.map((c,i)=>blend(c,b[i],k%4/4)),"#ffffff");});
      surface((x,y)=>{
        // Plates brushed in turn along and across the gun, so each takes the light alone.
        const d=(x+y*.5)%256,lay=d<128,grain=lay?fine(brushed,x,y):fine(brushed,x*.5+y,y-x*.5);
        const t=(lay?.56:.4)+.2*Math.sin((x*(lay?1:-1)+y*2)*TAU/512)*.7+grain*.15+(lay?fine(brushed,x+37,y*2):0)*.06+fine(specked,x,y)*.02;
        return pick(tints[Math.max(0,Math.min(8,4+broad(cloud,x,y)*7+Math.sin(y*TAU/512)*2.6|0))],t);
      });
      // A chamfer divides the plates: silver on one side, a gold hairline on the other.
      for(let k=-256;k<1024;k+=256) {
        wire(()=>path([[k+4,-8],[k-260,520]]),2.2,SILVER);
        wire(()=>path([[k+132,-8],[k-132,520]]),2,GOLD);
      }
    },
  },
  cobalt:anodized(["#01041c","#06206e","#1450d8","#3f96ff","#b5e2ff","#f4fbff"]),
  crimson:anodized(["#170106","#5c0518","#bd0f30","#f5405a","#ffb9b4","#fff4ee"]),
  emerald:anodized(["#00130b","#03482c","#0b8f56","#2fd48c","#b4ffdb","#f2fff9"]),
  carbon:{
    strip:[0,64], rough:[.42,.2,.3,.2], relief:1, wear:.25,
    base({surface}) {
      // 2 by 2 twill under clear resin. Each tow floats over two others, one step on
      // from its neighbour, and the two directions never take the light together.
      const tow=ramp("#030405","#0e1115","#272d35","#59636f","#a5b2c0","#f2f8ff"),brushed=brush(),specked=specks(),cloud=clouds();
      surface((x,y)=>{
        const u=x/16,v=y/16,i=u|0,j=v|0,up=(i-j&3)<2;
        const run=up?(v-j+(i-j&3?0:1))/2:(u-i+(i-j&3)-2)/2,side=(up?u-i:v-j)*2-1;
        const own=specked[(up?i*67+(j+(i-j&3)>>1)*131:j*71+(i-(i-j&3)>>1)*137)&65535],fiber=up?fine(brushed,y*.5+i*9,x*2):fine(brushed,x*.5+j*9,y*2);
        const round=Math.sqrt(1-side*side*.94),arch=Math.sin(Math.PI*Math.min(1,Math.max(0,run))),glint=Math.exp(-((run-.45)*(run-.45))*9);
        return pick(tow,(up?.12+.27*round+.2*glint*round:.09+.23*round+.1*glint*round)*(.4+.6*Math.min(1,arch*3.2))-side*.06+own*.035+fiber*(up?.11:.07)+broad(cloud,x,y)*.05);
      });
    },
  },
  obsidian:{
    strip:[64,128], rough:[.16,.2,.34,.2], relief:.8, metal:.3, wear:.3,
    base({surface,wire,khatam}) {
      // Volcanic glass: smoke held in it, and the shell-shaped ripples of a clean break.
      const glass=ramp("#020204","#08090e","#151722","#2f3346","#6f7690"),rim=cells("shell",4,55),cloud=clouds();
      surface((x,y)=>{
        const e=rim(x,y),a=broad(cloud,x,y);
        return pick(glass,.3+.6*a+.09*Math.sin(e*.5+a*5)*Math.exp(-e*.02)+.24*Math.exp(-e*.4)+.12*Math.sin((x+y+a*120)*TAU/512));
      });
      // Star and cross in gold hairline, a silver thread inside every star.
      for(let y=0;y<=512;y+=128)for(let x=0;x<=512;x+=128) {
        wire(()=>khatam(x,y,64),2.8);wire(()=>khatam(x,y,45),1.5,SILVER);
        wire(()=>khatam(x+64,y+64,26.5),1.9);
        wire(()=>khatam(x,y,9),1.6);
      }
    },
  },
  gold:{
    strip:[0,96], rough:[.5,.3,.44,.16], relief:1, wear:.35,
    base({surface,leaf,path,stroke}) {
      // Laurel in 24K: leaf laid over leaf, each one chased by hand over a satin ground.
      const satin=ramp("#2a1603","#7d4c0c","#c58a22","#f0c256","#ffefb0"),brushed=brush();
      surface((x,y)=>pick(satin,.34+.16*fine(brushed,x,y)));
      const shades=[["#3a1f04","#bb7a18","#f2c04a","#fff6cc"],["#3a1f04","#a66912","#e3ab38","#ffeaa0"],["#3a1f04","#cb8a22","#fbd56c","#fffbe2"]];
      // Twelve columns of sixteen leaves, laid from the muzzle back like roof tiles.
      const step=512/12;
      for(let c=-3;c<14;c++)for(let r=-1;r<=16;r++)leaf(540-c*step,r*32+(c&1?16:0),Math.PI,88,16,shades[((c+12)%12*5+(r+16)%16*3)%7%3]);
      // The graver left fine bright cuts.
      const random=dice(646);
      for(let n=0;n<240;n++) {const x=6+random()*490,y=3+random()*506,w=3+random()*7;path([[x,y],[x+w,y]]);stroke(n%2?"#fffbe08c":"#4a2a0666",.6);}
    },
  },
  golden_olive:{
    strip:[8,112], rough:[.46,.3,.46,.16], relief:1, wear:.35,
    base(tools) {
      const {surface,path,wire,dots,fill}=tools,brushed=brush(),cloud=clouds();
      const satin=ramp("#4a2b08","#a06a1a","#d9a036","#f4cb66","#fff1bd"),enamel=ramp("#010a07","#05241a","#0a4431","#14704c");
      // Satin gold over deep olive enamel, in bands of 128.
      surface((x,y)=>{
        const v=y%128,d=Math.min(Math.abs(v-14),Math.abs(v-114)),a=broad(cloud,x,y),g=fine(brushed,x,y);
        if(d<1.6)return pick(satin,.02);
        if(v>14 && v<114) {
          // Engine turning under the enamel.
          const s=Math.sin((v+5*Math.sin(x*TAU/32))*TAU/8);
          return pick(enamel,.5+.17*s+.5*a+.05*g);
        }
        return pick(satin,.58+.22*g+.3*a+(v<14?v:128-v)*-.012);
      });
      const beads=[];
      for(let y=0;y<=512;y+=128) {
        for(const s of [-14,14])wire(()=>path([[-8,y+s],[520,y+s]]),2);
        for(let x=0;x<=512;x+=12.8)beads.push([x,y]);
      }
      dots(beads,5.2,.7);fill("#2a1603");dots(beads,4.3);fill("#b97a1b");dots(beads,3.2,-.5);fill("#f2c552");dots(beads,1.2,-1.4);fill("#fffbe2");
      for(let n=0;n<4;n++)branch(tools,{row:64+n*128,turn:n%2*Math.PI,sway:12,long:50,half:8.5,fruit:7.5,jewel:JADE});
    },
  },
  verdant_cyber:{
    strip:[32,128],
    base({ctx,fade,rect,path,stroke}) {
      // Fine 2 by 2 twill, each tow with its own sheen.
      rect("#050a09",0,0,512,512);
      for(let j=0;j<32;j++)for(let i=0;i<32;i++) {
        const x=i*16,y=j*16,warp=(i+j)%4<2,g=warp?ctx.createLinearGradient(x,y,x+16,y):ctx.createLinearGradient(x,y,x,y+16);
        g.addColorStop(0,"#050908");g.addColorStop(.5,warp?"#26332f":"#17211f");g.addColorStop(1,"#060b0a");
        rect(g,x+.5,y+.5,15,15);
      }
      // Two brushed titanium trims with a bevel on either edge.
      const random=dice(518);
      for(const y of [0,256]) {
        rect("#98a5a4",0,y+4,512,22);
        for(let k=0;k<11;k++)rect(k%2?"#dfe8e6":"#7f8d8c",0,y+4.6+k*2,512,.7+random()*.9);
        rect("#f2fbf8",0,y+4,512,1.6);rect("#3b4745",0,y+24,512,2);
        for(let x=32;x<512;x+=128) {path([[x,y+4],[x+12,y+26]]);stroke("#0a1211",3.4);path([[x+8,y+4],[x+20,y+26]]);stroke("#0a1211",3.4);}
      }
    },
    lit({path,neon,dot,fill}) {
      const EMERALD=["#12f59a","#e0fff2"], TEAL=["#16e0e8","#e2ffff"];
      // Vines wind like stems and branch at right angles like traces, ending in buds.
      for(const [row,turn,c] of [[92,0,EMERALD],[176,2.2,TEAL],[348,3.6,EMERALD],[432,5.4,TEAL]]) {
        const at=x=>row+19*Math.sin(x*TAU/512+turn)+8*Math.sin(3*x*TAU/512+turn),stem=[];
        for(let x=-8;x<=520;x+=8)stem.push([x,at(x)]);
        path(stem);neon(...c,3.6);
        for(let n=0;n<8;n++) {
          const x=20+n*64,y=at(x),s=n%2?1:-1,w=15+n%3*7;
          for(const dx of [0,-512]) {
            path([[x+dx,y],[x+dx+11,y+s*13],[x+dx+11+w,y+s*13]]);neon(...c,2);
            path([[x+dx+18,y+s*13],[x+dx+26,y+s*22],[x+dx+36,y+s*22]]);neon(...c,1.5);
            // A bud: the outline of a leaf around a lit cell.
            const bx=x+dx+11+w,by=y+s*13;
            path([[bx,by],[bx+6,by-5],[bx+16,by],[bx+6,by+5],[bx,by]]);neon(...c,1.5);
            dot(bx+7,by,1.7);fill(c[1]);
          }
          dot(x,y,3.2);fill(c[1]);
        }
      }
    },
  },
  solar_chrome:{
    strip:[176,128],
    base({ctx,path,stroke,rect}) {
      // Liquid metal: a tight ramp of sky, horizon and floor bent by slow waves.
      const ramp=["#241d18","#5b4d42","#b3a797","#f6f1e8","#ffffff","#d9d5cf","#8d8a88","#443d39","#d8a64f","#fff0c9","#c9b79a","#655a52"];
      const mix=t=>{
        const a=(t%1+1)%1*12,i=Math.floor(a),k=a-i,hex=n=>[1,3,5].map(o=>parseInt(ramp[n%12].slice(o,o+2),16)),p=hex(i),q=hex(i+1);
        return "rgb("+p.map((v,n)=>Math.round(v+(q[n]-v)*k)).join(",")+")";
      };
      rect("#b3a797",0,0,512,512);
      for(let k=-22;k<150;k++) {
        const pts=[];
        for(let x=0;x<=512;x+=8) {const a=x*TAU/512;pts.push([x,k*4+34*Math.sin(a)+15*Math.sin(2*a+k*TAU/128)+6*Math.sin(3*a-k*TAU/64)]);}
        path(pts);stroke(mix(k/64),7);
      }
      // Anodized micro-hex, milled into two wandering bands.
      const w=32,h=512/18;
      for(let j=0;j<18;j++)for(let i=0;i<16;i++) {
        const x=i*w+j%2*w/2,y=j*h,a=x*TAU/512;
        const off=Math.min(...[128,384].map(b=>Math.abs(y-b-18*Math.sin(a+b))));
        if(off>62)continue;
        const r=h*2/3*(off<44?.9:.62);
        around(x,y,24,(cx,cy)=>{
          const hex=q=>[0,1,2,3,4,5,0].map(n=>[cx+q*Math.sin(n*TAU/6)*w*.75/h,cy-q*Math.cos(n*TAU/6)]);
          const g=ctx.createLinearGradient(cx,cy-r,cx,cy+r);g.addColorStop(0,"#7a4308");g.addColorStop(.55,"#d98a1c");g.addColorStop(1,"#ffd27a");
          path(hex(r));ctx.fillStyle=g;ctx.fill();stroke("#2a1504",2.6);
          path(hex(r*.62));stroke("#fff0bd",1.3);
        });
      }
    },
    lit({path,neon,dot,fill}) {
      const PLASMA=["#ffab2e","#fff6d8"];
      for(const b of [128,384])for(const s of [-1,1]) {
        const pts=[];
        for(let x=-8;x<=520;x+=8)pts.push([x,b+18*Math.sin(x*TAU/512+b)+s*70]);
        path(pts);neon(...PLASMA,1.8);
        for(let n=0;n<4;n++) {const x=64+n*128;dot(x,b+18*Math.sin(x*TAU/512+b)+s*70,3);fill("#fff6d8");}
      }
    },
  },
  sakura_neon:{
    strip:[64,128],
    base({fade,rect,path,stroke}) {
      fade("#0b0a26","#1a1650","#0d0b2e","#221a5e","#0b0a26");
      for(let k=0;k<512;k+=32) {rect("#8f86ff14",k,0,1.4,512);rect("#8f86ff14",0,k,512,1.4);}
      // Faceted blossoms, engraved into the alloy.
      for(const [x,y,r] of [[96,16,60],[352,16,60],[224,256,60],[480,256,60]])around(x,y,r+6,(cx,cy)=>{
        for(let n=0;n<5;n++) {
          const a=n*TAU/5-TAU/4,at=(q,t)=>[cx+r*q*Math.cos(a+t),cy+r*q*Math.sin(a+t)];
          path([at(.16,0),at(.62,-.5),at(.95,-.26),at(.8,0),at(.95,.26),at(.62,.5),at(.16,0)]);stroke("#7a63e055",5);stroke("#c6b4ff8c",1.6);
          path([at(.2,0),at(.62,0)]);stroke("#c6b4ff66",1.2);
        }
      });
    },
    lit({path,neon,dot,rect}) {
      for(let row=0;row<2;row++) {
        const y=row*256,s=row*128;
        // A long blade line that steps around every character.
        for(const [c,core,dy] of [[...MAGENTA,60],[...CYAN,196]])for(const dx of [s,s-512]) {
          const e=dy===60?-1:1;
          path([[dx,y+dy],[dx+150,y+dy],[dx+168,y+dy+e*18],[dx+290,y+dy+e*18],[dx+308,y+dy],[dx+512,y+dy]]);neon(c,core,3);
          path([[dx+178,y+dy+e*28],[dx+280,y+dy+e*28]]);neon(c,core,1.6);
          for(let n=0;n<4;n++)rect(c,dx+330+n*12,y+dy+e*10-3,7,6);
        }
        for(let n=0;n<4;n++) {
          const [c,core]=(n+row)%2?CYAN:MAGENTA,x=n*128+64,cy=y+128,k=n%2?7:9;
          around(x,cy,58,(px,py)=>{
            for(const line of glyphs[(n+row*3)%5]) {
              const pts=[];
              for(let i=0;i<line.length;i+=2)pts.push([px+(line[i]-3)*k,py+(line[i+1]-3)*k]);
              path(pts);neon(c,core,n%2?2.6:3.4);
            }
            // Corner brackets frame the larger characters.
            if(n%2===0)for(const a of [-1,1])for(const b of [-1,1]) {path([[px+a*42,py+b*26],[px+a*42,py+b*38],[px+a*30,py+b*38]]);neon(...(c===CYAN[0]?MAGENTA:CYAN),1.8);}
            else {dot(px,py,34);neon(c,core,1.5);}
          });
        }
      }
    },
  },
  alquds_gold:{
    strip:[8,144], rough:[.3,.2,.4,.15], relief:1, wear:.2, quiet:true,
    base(tools) {
      const {surface,path,wire,khatam,dots,fill}=tools,cloud=clouds(),specked=specks(),sewing=cross(),brushed=brush();
      const jewel=ramp("#010a07","#032219","#06402f","#0b6044","#128456"),threads=[,ramp("#0d0701","#7c4c0a","#e6a932","#ffdf82","#fffbe0"),ramp("#0d0701","#6b4209","#c58a26","#f2c059","#fff0b6")];
      const plan=Uint8Array.from({length:128*64},(_,n)=>n<128*36?gilt(n%128,n>>7):0);
      surface((x,y)=>{
        const u=x/4,v=(y/4+62)%64,i=u|0,j=v|0,c=plan[j*128+i],a=broad(cloud,x,y);
        if(c)return pick(threads[c],sewing[((v-j)*32|0)<<5|(u-i)*32]*(1.08+a*.2)+specked[j*128+i]*.05+fine(brushed,x,y)*.04);
        // Emerald over engine-turned silver, deep and wet.
        return pick(jewel,(.52+.17*Math.sin((y+5*Math.sin(x*TAU/32))*TAU/8)+.46*a)*under(plan,128,i,j&63,u-i,v-j));
      });
      // Every star is set in a bezel of gold wire, with a small one at its heart.
      for(const y of [80,336])for(let x=64;x<512;x+=128) {wire(()=>khatam(x,y,62),2);wire(()=>khatam(x,y,15),1.2);}
      // Granulation: a row of gold beads between two wires on either side of the olive.
      const beads=[];
      for(const y of [160,256,416,512,0]) {
        for(const d of [-5,5])wire(()=>path([[-8,y+d],[520,y+d]]),1.3);
        for(let x=0;x<=512;x+=8)beads.push([x,y]);
      }
      dots(beads,3.5,.6);fill("#120a02");dots(beads,2.9);fill("#a86c16");dots(beads,2.2,-.35);fill("#efbd4b");dots(beads,.9,-1);fill("#fffbe2");
      for(const [row,turn] of [[208,0],[464,Math.PI]])branch(tools,{row,turn,sway:8,long:40,half:7.5,fruit:6,jewel:JADE});
    },
    lit({ctx,path,stroke}) {
      // Only the crown of the heaviest thread and of the stems shimmers.
      ctx.beginPath();
      for(const top of [8,264])for(let j=0;j<36;j++)for(let i=0;i<128;i++)if(gilt(i,j)===1) {
        const x=i*4,y=top+j*4;ctx.moveTo(x+3.4,y+.6);ctx.lineTo(x+.6,y+3.4);
      }
      stroke("#c48a22",1.1);stroke("#ffe7a0",.4);
      for(const [row,turn] of [[208,0],[464,Math.PI]]) {
        const line=[];
        for(let x=-8;x<=520;x+=8)line.push([x,row+8*Math.sin(x*TAU/256+turn)]);
        path(line);stroke("#e2a631",1.4);
      }
    },
  },
  tide:{
    strip:[40,112], rough:[.1,.3,.3,.2], relief:1, metal:.05, wear:.1,
    base({surface}) {
      // Sunlight through shallow water: a net of bright caustics over sea glass.
      const sea=ramp("#012430","#04505c","#0a8089","#23b9b3","#86ecd8","#f6fff0","#ffffff"),near=cells("caustic",6,71),cloud=clouds(),brushed=brush();
      surface((x,y)=>{
        const e=near(x,y),f=near((x*2+90)%512,(y*2+40)%512),a=broad(cloud,x,y);
        const sun=.5+.5*Math.sin((x*2+y+150*a)*TAU/512);
        return pick(sea,.24+.34*a+.07*Math.sin((y+18*Math.sin(x*TAU/256))*TAU/64)+(.24+.46*sun)*Math.exp(-e*.44)+.22*Math.exp(-e*.08)+.2*Math.exp(-f*.2)+fine(brushed,x,y)*.018);
      });
    },
  },
  tatreez:{
    strip:[40,216], rough:[.88,.58,.3,.2], relief:1, wear:0,
    base(tools) {
      sewn(tools,80,panel,[,ramp("#16040a","#61061a","#c41230","#f04a55","#ffc4b8"),ramp("#1b120c","#85694a","#e6d3ac","#fff4da","#ffffff"),ramp("#170b03","#7e4a0c","#dd9a2b","#ffcf6c","#fff6d2"),ramp("#04100a","#07422b","#138a55","#4fce8e","#dafbe6")],
        ramp("#07040a","#150d18","#2c2030","#57455a"));
    },
  },
  keffiyeh:{
    strip:[96,128], rough:[.9,.66,.3,.2], relief:1, wear:0,
    base(tools) {
      sewn(tools,128,net,[,ramp("#000001","#07070a","#16161c","#3a3a45","#a5a5b6")],ramp("#8b8069","#c9bfa6","#ece5d2","#fdfaf0","#ffffff"));
    },
  },
  flag:{
    strip:[0,256], rough:[.86,.58,.3,.2], relief:1, wear:0,
    base(tools) {
      // Two flags to the tile, stitch by stitch. The red triangle sits at the hoist,
      // across the side of the receiver.
      sewn(tools,96,(i,j)=>{j%=48;return i<32-Math.abs(j-23.5)*1.34?4:j<16?1:j<32?2:3;},[,
        ramp("#000001","#060608","#131318","#34343d","#8e8e9c"),ramp("#a59e90","#d3cdc0","#f5f2e9","#ffffff","#ffffff"),
        ramp("#01170c","#004f2a","#00843f","#34bb72","#c6f5d8"),ramp("#1f0207","#7d0519","#d3112f","#f8505c","#ffc9c4")],ramp("#000000","#000000"));
    },
  },
};
// What a swatch shows of the finishes that are still drawn from the atlas or from shapes.
const strips={factory:[150,128],mosaic:[0,256],watermelon:[0,128],night:[0,128],olive:[64,192],key:[0,128],sunbird:[96,160],dusk:[150,160],urban:[0,128]};
/** Where the tile lands on a canvas. A wide swatch shows one strip of it, in the
 *  proportions it will have on screen, and repeats it as often as it takes. */
function framing(canvas,strip) {
  const {width,height,clientWidth,clientHeight}=canvas;
  if(width===height)return {top:0,sx:width/512,sy:width/512,wide:width};
  const [top,tall]=strip ?? [0,128],sy=height/tall,tile=Math.round(512*sy*(clientWidth && clientHeight?width/height*clientHeight/clientWidth:1));
  return tile<width ? {top,sx:tile/512,sy,wide:tile} : {top,sx:clientWidth && clientHeight?tile/512:sy,sy,wide:width};
}
/** The lit lines alone, on black. Returns false for a finish that gives no light. */
export function drawGlow(canvas,paint) {
  const ctx=canvas.getContext("2d"),lit=paint.glow && patterns[paint.id]?.lit;
  if(!ctx || !lit)return false;
  ctx.save();ctx.scale(canvas.width/512,canvas.height/512);
  ctx.fillStyle="#000";ctx.fillRect(0,0,512,512);
  lit(kit(ctx,canvas,null,false));ctx.restore();
  return true;
}

// Each click in the Gunsmith rebuilds the menu. Its swatches are copied from the ones
// they replace, which are still alive at that moment; none is kept once it is gone.
const shown=new Map();
export function drawFinish(canvas, paint, atlas) {
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const {id,tint=[.18,.21,.23],tile}=paint,drawn=patterns[id],printed=!drawn && !!atlas && tile>=4 && tile<=13;
  const view=framing(canvas,drawn?drawn.strip:strips[id]),{top,sx,sy,wide}=view;
  if(typeof document!=="undefined" && canvas.width<=512) {
    const key=[id,canvas.width,canvas.height,sx,printed].join(),last=shown.get(key)?.deref();
    shown.set(key,new WeakRef(canvas));
    if(last && last!==canvas && !last.getContext("2d").isContextLost?.())return void ctx.drawImage(last,0,0);
  }
  const random=dice(9127),tools=kit(ctx,canvas,view),{rect,stroke:line}=tools;
  const color=tint.map(n=>Math.round(255*Math.pow(n,.55)));
  const tone=v=>"rgb("+color.map(x=>Math.min(255,Math.round(x*v))).join(",")+")";
  ctx.save();ctx.scale(sx,sy);if(top)ctx.translate(0,-top);
  if (drawn) {
    drawn.base(tools);if(!drawn.quiet)drawn.lit?.(tools);
  } else if (id==="desert" || id==="urban" || id==="tiger" || id==="terrace") {
    rect(tone(.9),0,0,512,512);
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
  } else if (printed) {
    const k=atlas.width/4;
    ctx.drawImage(atlas,k*(tile%4+1/24),k*(Math.floor(tile/4)+1/24),k*11/12,k*11/12,0,0,512,512);
  } else {
    const g=ctx.createLinearGradient(0,0,0,512);
    [1,.48,1.45,.81,.38,1].forEach((v,i)=>g.addColorStop(i/5,tone(v)));
    rect(g,0,0,512,512);
    for(let i=-512;i<512;i+=128) {
      ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+512,512);
      line("#07121a94",44);line(tone(1.6),4);
    }
  }
  // Fine scuffs from handling run along the gun, and close over the edge of the tile.
  const scuffs=Math.round((canvas.width>=512?3200:140)*(drawn?.wear ?? 1));
  for (let i=0;i<scuffs;i++) {
    const x=random()*512,y=3+random()*508,w=random()*60,c=i%2?"#0609181a":"#fff4c816";
    rect(c,x,y,w,.56);if(x+w>512)rect(c,x-512,y,w,.56);
    if (i%51===0) {
      const long=random()*18;
      for(const from of x+long>512?[x,x-512]:[x]) {ctx.beginPath();ctx.moveTo(from,y);ctx.lineTo(from+long,y-3);line("#f9f5de80",.65);}
    }
  }
  ctx.restore();
  for(let x=wide;x<canvas.width;x+=wide)ctx.drawImage(canvas,0,0,wide,canvas.height,x,0,wide,canvas.height);
}

/** Turns the paint into its surface: R height for bump mapping, G roughness, B metalness. */
function surfaceOf({data,width:size},paint) {
  const {rough,relief=.7,metal=paint.metal ?? .15,inlay=paint.inlay ?? 1}=patterns[paint.id] ?? {};
  const [g0,g1,m0,m1]=rough ?? [.71-.27*metal,.38-.27*metal,.44,.18];
  const light=new Float32Array(size*size),mean=new Float32Array(1024),cell=size/32;
  for(let y=0,n=0;y<size;y++)for(let x=0;x<size;x++,n++) {
    const i=n*4,l=light[n]=(data[i]*.29+data[i+1]*.59+data[i+2]*.12)/255;
    mean[(y/cell|0)*32+(x/cell|0)]+=l/cell/cell;
  }
  // Height is measured against the paint around it, so a black thread stands as proud
  // of the cloth as a white one and a wide dark band is not a pit.
  const row=new Float32Array(33);
  for(let y=0,n=0;y<size;y++) {
    const v=y/cell+31.5,j=v|0,b=v-j;
    for(let x=0;x<33;x++)row[x]=mean[(j&31)*32+(x&31)]*(1-b)+mean[(j+1&31)*32+(x&31)]*b;
    for(let x=0;x<size;x++,n++) {
      const u=(x/cell+31.5)%32,k=u|0,around=row[k]+(row[k+1]-row[k])*(u-k),l=light[n],i=n*4,bare=l>inlay,proud=l-around;
      data[i]=128+relief*205*proud+44*(l-.5);
      data[i+1]=Math.max(30,255*((bare?m0+(m1-m0)*l:g0+(g1-g0)*l)-.1*proud));
      data[i+2]=Math.min(255,(bare?1:metal)*231+l*22);
    }
  }
}

const cache=new Map();
export function finishMaps(paint,atlas) {
  if (!paint?.tint || typeof document==="undefined") return null;
  // Only the atlas finishes change once skins.webp has arrived.
  const key=paint.id+(!patterns[paint.id] && !!atlas && paint.tile>=4);
  const hit=cache.get(key);
  if(hit) {hit.refs++;return hit;}
  const make=size=>{const c=document.createElement("canvas");c.width=c.height=size;return c;};
  const size=paint.detail??512,tile=make(1024),surface=make(size);
  drawFinish(tile,paint,atlas);
  const ctx=surface.getContext("2d");
  ctx.drawImage(tile,0,0,size,size);
  const image=ctx.getImageData(0,0,size,size);
  surfaceOf(image,paint);
  ctx.putImageData(image,0,0);
  const ink=new THREE.CanvasTexture(tile),pbr=new THREE.CanvasTexture(surface);
  ink.colorSpace=THREE.SRGBColorSpace;
  let glow=null;
  if(paint.glow) {
    // As sharp as the paint: on a lit line this is the map the eye sees.
    const lines=make(1024);
    if(drawGlow(lines,paint)) {glow=new THREE.CanvasTexture(lines);glow.colorSpace=THREE.SRGBColorSpace;}
  }
  // A gun measures its paint downwards from the sight line, so the first row of the
  // canvas belongs at the top: flags fly the right way up and light falls from above.
  for(const t of [ink,pbr,glow]) if(t) {t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;filter(t);}
  const maps={ink,pbr,glow,refs:1,dispose(){
    if(--maps.refs) return;
    cache.delete(key);ink.dispose();pbr.dispose();glow?.dispose();
  }};
  cache.set(key,maps);
  return maps;
}
