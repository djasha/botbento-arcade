// A single repeatable tile for the swatch and the physical material. Only the
// current weapons allocate full-resolution canvases. The last owner frees both.
import * as THREE from "three";
import { filter } from "./assets.js";

// Drawn finishes on a 512 px tile that repeats in both directions. base is the
// material and lit the lines that also give light, so one drawing serves the
// swatch, the paint and the emissive map.
const TAU=Math.PI*2;
function kit(ctx) {
  const path=points=>{ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));};
  const stroke=(c,w)=>{ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();};
  const fill=c=>{ctx.fillStyle=c;ctx.fill();};
  const rect=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  const dot=(x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,TAU);};
  // A soft halo under a coloured line with a pale, hot core.
  const neon=(color,core,w)=>{stroke(color+"30",w*4.5);stroke(color+"70",w*2.3);stroke(color,w);stroke(core,w*.36);};
  const fade=(...stops)=>{const g=ctx.createLinearGradient(0,0,0,512);stops.forEach((c,i)=>g.addColorStop(i/(stops.length-1),c));rect(g,0,0,512,512);};
  return {ctx,path,stroke,fill,rect,dot,neon,fade};
}
/** The same numbers on every machine and for every size of canvas. */
function dice(seed) {return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
/** Draws again across the edge, so a motif that leaves the tile comes back in. */
const around=(x,y,r,draw)=>{
  for(const dx of [0,-512,512])for(const dy of [0,-512,512])
    if(x+dx>-r && x+dx<512+r && y+dy>-r && y+dy<512+r)draw(x+dx,y+dy);
};
const CYAN=["#12dcff","#e2fdff"], MAGENTA=["#ff2bd1","#ffe4fa"];
const ripple=(x,y)=>{
  const a=x*TAU/512,b=y*TAU/512;
  return y+30*Math.sin(a+b)+13*Math.sin(2*a-2*b+1)+6*Math.cos(5*a+b);
};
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
// Al-Quds Gold: one 64 by 28 stitch band of eight-pointed stars, with cypress
// trees between them and a zigzag border. 1 and 2 are the two weights of gold.
function gilt(i,j) {
  const u=Math.abs(i%32-15.5),v=Math.abs(j-13.5),w=15.5-u,d=u+v;
  if(v>12)return 1;
  if(v>10)return (i+(j<14?0:2))%4<2?2:0;
  if(d<2)return 1;
  if(u<9 && v<9 && (Math.abs(u-v)<1.5 || Math.min(u,v)<1))return d<11?1:2;
  if(d>=9 && d<11)return 2;
  if(w<1 && v<9)return 1;
  if(w<4 && v<8 && Math.abs(v-2*w)%4<1.6)return 2;
  return 0;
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
const patterns={
  cyber_pulse:{
    base({fade,rect,path,stroke}) {
      fade("#0a0f1a","#1c2738","#080b14","#152033","#0a0f1a");
      for(let y=0;y<512;y+=64)for(let x=0;x<512;x+=64) {
        rect((x+y)%128?"#ffffff08":"#00000038",x+3,y+3,58,58);
        path([[x+4,y+60],[x+4,y+4],[x+60,y+4]]);stroke("#7f9cc02e",1.4);
      }
    },
    lit({path,neon,dot,fill}) {
      for(let k=0;k<8;k++) {
        const y=32+k*64,[c,core]=k%2?MAGENTA:CYAN,x=k*192%512,up=k%4<2?-24:24;
        // The trunk line steps to another lane and back; a branch ends in a pad.
        const trunk=[[0,y],[96,y],[96+Math.abs(up),y+up],[232,y+up],[232+Math.abs(up),y],[512,y]];
        for(const dx of [x,x-512]) {
          path(trunk.map(([a,b])=>[a+dx,b]));neon(c,core,4);
          path([[320+dx,y],[340+dx,y+20],[430+dx,y+20]]);neon(c,core,2.6);
          path([[128+dx,y-up*.2],[208+dx,y-up*.2]]);neon(c,core,2);
          for(const [px,py,r] of [[437,y+20,7],[121,y-up*.2,5],[215,y-up*.2,5]]) {dot(px+dx,py,r);neon(c,core,2.6);}
          dot(288+dx,y,6);fill(core);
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
    from:64,
    base({fade,path,stroke}) {
      fade("#0b0a18","#15132a","#0b0a18");
      for(let k=0;k<512;k+=8) {
        path([[k,0],[k,512]]);stroke("#6e6aa01f",1);
        path([[0,k],[512,k]]);stroke("#00000059",1);
      }
    },
    lit({ctx,stroke}) {
      const colors=["","#e3122f","#ffc343","#10b56b"],shine=["","#ff8d8f","#fff0b8","#8df5bf"];
      const crosses=(c,slope)=>{
        ctx.beginPath();
        for(let j=0;j<64;j++)for(let i=0;i<64;i++)if(stitch(i,j)===c) {
          const x=i*8,y=j*8;
          if(slope!==1){ctx.moveTo(x+1.2,y+1.2);ctx.lineTo(x+6.8,y+6.8);}
          if(slope!==-1){ctx.moveTo(x+6.8,y+1.2);ctx.lineTo(x+1.2,y+6.8);}
        }
      };
      for(let c=1;c<4;c++) {
        crosses(c,0);stroke(colors[c]+"40",4.6);stroke(colors[c],2.9);
        crosses(c,1);stroke(shine[c],.9);
      }
    },
  },
  sakura_glitch:{
    base({ctx,fade,rect,path,fill}) {
      fade("#24082f","#7d1168","#2a0c4d","#a3166f","#24082f");
      const random=dice(77);
      // Blossoms are cut into strips, and every strip has slipped sideways.
      for(const [x,y,r] of [[92,66,54],[352,52,44],[222,196,60],[468,232,50],[86,338,50],[338,380,64],[212,474,42]]) for(let k=-r;k<r;k+=12) {
        const slip=random()<.45?(random()-.5)*46:0;
        around(x,y,r+30,(cx,cy)=>{
          ctx.save();ctx.beginPath();ctx.rect(cx-r-40,cy+k,2*r+80,10.5);ctx.clip();
          for(const [dx,c] of [[-6,"#19e3ffb0"],[6,"#ff1fb4c0"],[0,"#ffd3ee"]])for(let n=0;n<5;n++) {
            const a=n*TAU/5-TAU/4,at=(q,t)=>[cx+dx+slip+r*q*Math.cos(a+t),cy+r*q*Math.sin(a+t)];
            path([at(.12,0),at(.55,-.5),at(.86,-.36),at(.97,-.14),at(.84,0),at(.97,.14),at(.86,.36),at(.55,.5)]);fill(c);
          }
          ctx.restore();
        });
      }
      for(let y=0;y<512;y+=8)rect("#07001452",0,y,512,2.6);
    },
    lit({rect}) {
      const random=dice(4021);
      for(let i=0;i<46;i++) {
        const y=Math.floor(random()*64)*8,x=random()*512,w=20+random()*110,h=random()<.25?6:3;
        around(x+w/2,y,w/2+8,(cx,cy)=>{
          rect("#14e4ff",cx-w/2-5,cy+3,w,h);rect("#ff22c4",cx-w/2+5,cy+3+h*.6,w,h);rect("#fff4fd",cx-w/2+5,cy+3+h*.4,w-10,h*.5);
        });
      }
    },
  },
  arctic_frost:{
    base({ctx,path,fill,stroke}) {
      const N=8,random=dice(311),grid=Array.from({length:N*N},()=>[random()*42-21,random()*42-21,random()]);
      const cell=(i,j)=>grid[(j+N)%N*N+(i+N)%N],at=(i,j)=>{const g=cell(i,j);return [i*64+g[0],j*64+g[1]];};
      const ice=["#f6fcff","#d3ecf8","#a9d8ee","#7fbfe0","#e6f5fc","#5fa6cf"];
      // One cell beyond the tile on every side closes the seam.
      for(let j=-1;j<=N;j++)for(let i=-1;i<=N;i++) {
        const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1),seed=cell(i,j)[2];
        for(const [n,tri] of [[a,b,c],[a,c,d]].entries()) {
          const tone=(seed*97+n*.37)%1,metal=tone>.78,[x0,y0]=tri[0],[x1,y1]=tri[2];
          const shade=ctx.createLinearGradient(x0,y0,x1,y1);
          shade.addColorStop(0,metal?"#6f7a86":ice[Math.floor(tone*7)%6]);shade.addColorStop(1,metal?"#c3ccd4":ice[Math.floor(tone*7+2)%6]);
          path([...tri,tri[0]]);fill(shade);
          if(metal) {
            ctx.save();ctx.clip();
            for(let k=-48;k<112;k+=5) {path([[a[0]-40,a[1]+k],[a[0]+120,a[1]+k-14]]);stroke(k%2?"#ffffff4a":"#2b36413d",1.3);}
            ctx.restore();
          }
          path([...tri,tri[0]]);stroke("#ffffffd0",1.8);
          const m=[(tri[0][0]+tri[1][0]+tri[2][0])/3,(tri[0][1]+tri[1][1]+tri[2][1])/3];
          if(!metal)for(const v of tri){path([m,v]);stroke("#ffffff52",1);}
        }
      }
    },
  },
  damascus_obsidian:{
    base({rect,path,stroke}) {
      rect("#101116",0,0,512,512);
      const random=dice(907),tones=Array.from({length:128},()=>random());
      const curve=y=>{const pts=[];for(let x=0;x<=512;x+=4)pts.push([x,ripple(x,y)]);path(pts);};
      for(let n=-16;n<144;n++) {
        const t=tones[(n+128)%128],v=Math.round(20+t*t*150);
        curve(n*4);stroke("rgb("+v+","+(v+3)+","+(v+11)+")",1+t*2.6);
      }
      for(const y of [62,318])for(const dy of [0,-512,512]) {
        curve(y+dy);stroke("#0a0805",7);curve(y+dy);stroke("#a8741f",4);curve(y+dy-.8);stroke("#ffdf8e",1.5);
        // Hairline offshoots leave the vein and fade back into the steel.
        for(let k=0;k<6;k++) {
          const pts=[],from=24+k*80,s=k%2?1:-1;
          for(let x=0;x<=56;x+=4)pts.push([from+x,ripple(from+x,y+dy+s*x*.42)]);
          path(pts);stroke("#c9963a",1.5);
        }
      }
    },
  },
  golden_olive:{
    base({ctx,fade,rect,path,dot,fill,stroke}) {
      fade("#e3ca92","#fff3d3","#d2b377","#f7e3b4","#e3ca92");
      const random=dice(1402);
      for(let i=0;i<760;i++) {
        const x=random()*512,y=random()*512,w=60+random()*200;
        for(const dx of [0,-512])rect(i%2?"#ffffff3d":"#8f6d3a1f",x+dx,y,w,.8);
      }
      for(const [row,turn] of [[64,0],[192,Math.PI],[320,0],[448,Math.PI]]) {
        const stem=x=>row+17*Math.sin(x*TAU/256+turn),line=[];
        for(let x=-8;x<=520;x+=8)line.push([x,stem(x)]);
        path(line);stroke("#5b3c12",5.4);path(line);stroke("#fff0c4",1.5);
        for(let n=0;n<16;n++)for(const dx of [0,-512,512]) {
          const x=n*32,y=stem(x),s=n%2?1:-1,a=Math.atan(17*TAU/256*Math.cos(x*TAU/256+turn))+s*.82;
          if(x+dx<-60 || x+dx>560)continue;
          ctx.save();ctx.translate(x+dx,y);
          if(n%4===1) {
            ctx.rotate(a);path([[0,0],[16,0]]);stroke("#5b3c12",2);
            dot(24,0,9);fill("#7d8a3c");stroke("#4a3510",2.6);dot(21,-3,2.7);fill("#fbf3c0");
          } else {
            ctx.rotate(a);ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(20,-13,46,0);ctx.quadraticCurveTo(20,13,0,0);
            fill(n%3?"#a07b35":"#8b8440");stroke("#54380f",2.6);
            path([[4,-.6],[40,-.6]]);stroke("#ffeebb",1.5);
          }
          ctx.restore();
        }
      }
    },
  },
  verdant_cyber:{
    from:32,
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
    from:176,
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
    from:64,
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
    from:12,
    base({ctx,fade,rect,path,dot,fill,stroke}) {
      fade("#04100c","#0a2a1f","#06180f","#0b2c22","#04100c");
      for(let k=0;k<512;k+=8) {rect("#7fe0b40b",k,0,1,512);rect("#0000004d",0,k,512,1);}
      // Embroidery: each cross is couched on a dark thread, so the gold stands proud.
      for(const top of [16,272]) {
        const crosses=(c,grow)=>{
          ctx.beginPath();
          for(let j=0;j<28;j++)for(let i=0;i<64;i++)if(gilt(i,j)===c) {
            const x=i*8,y=top+j*5;
            ctx.moveTo(x+1.2-grow,y+.6);ctx.lineTo(x+6.8+grow,y+4.6);ctx.moveTo(x+6.8+grow,y+.6);ctx.lineTo(x+1.2-grow,y+4.6);
          }
        };
        for(const [c,gold,shine] of [[1,"#f0b83c","#fff1b8"],[2,"#cf922a","#ffdf8e"]]) {
          crosses(c,.6);stroke("#2a1a04",5);crosses(c,0);stroke(gold,3);stroke(shine,.8);
        }
      }
      // Olive branches between the bands, leaf by leaf.
      for(const [row,turn] of [[208,0],[464,Math.PI]]) {
        const stem=x=>row+11*Math.sin(x*TAU/256+turn),line=[];
        for(let x=-8;x<=520;x+=8)line.push([x,stem(x)]);
        path(line);stroke("#2a1a04",6);path(line);stroke("#e2a631",3.2);path(line);stroke("#fff1b8",1);
        for(let n=0;n<16;n++)for(const dx of [0,-512,512]) {
          const x=n*32,s=n%2?1:-1;
          if(x+dx<-60 || x+dx>560)continue;
          ctx.save();ctx.translate(x+dx,stem(x));ctx.rotate(Math.atan(11*TAU/256*Math.cos(x*TAU/256+turn))+s*.74);
          if(n%4===1) {path([[0,0],[13,0]]);stroke("#cf922a",1.8);dot(20,0,7);fill("#f0b83c");stroke("#2a1a04",2);dot(17.6,-2.4,2);fill("#fff6d0");}
          else {
            ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(17,-10,38,0);ctx.quadraticCurveTo(17,10,0,0);
            fill(n%3?"#e2a631":"#c78b26");stroke("#2a1a04",2);path([[4,0],[33,0]]);stroke("#fff1b8",1.2);
          }
          ctx.restore();
        }
      }
    },
    lit({ctx,path,stroke}) {
      // Only the heaviest thread and the stems shimmer.
      ctx.beginPath();
      for(const top of [16,272])for(let j=0;j<28;j++)for(let i=0;i<64;i++)if(gilt(i,j)===1) {
        const x=i*8,y=top+j*5;ctx.moveTo(x+1.2,y+.6);ctx.lineTo(x+6.8,y+4.6);ctx.moveTo(x+6.8,y+.6);ctx.lineTo(x+1.2,y+4.6);
      }
      stroke("#f0b83c",2.4);stroke("#fff1b8",.8);
      for(const [row,turn] of [[208,0],[464,Math.PI]]) {
        const line=[];
        for(let x=-8;x<=520;x+=8)line.push([x,row+11*Math.sin(x*TAU/256+turn)]);
        path(line);stroke("#f0b83c",2.4);
      }
    },
  },
};
/** The lit lines alone, on black. Returns false for a finish that gives no light. */
export function drawGlow(canvas,paint) {
  const ctx=canvas.getContext("2d"),lit=paint.glow && patterns[paint.id]?.lit;
  if(!ctx || !lit)return false;
  ctx.save();ctx.scale(canvas.width/512,canvas.height/512);
  ctx.fillStyle="#000";ctx.fillRect(0,0,512,512);
  lit(kit(ctx));ctx.restore();
  return true;
}

export function drawFinish(canvas, paint, atlas) {
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const {id,tint=[.18,.21,.23],tile}=paint;
  const random=dice(9127),tools=kit(ctx),{rect,stroke:line}=tools;
  const color=tint.map(n=>Math.round(255*Math.pow(n,.55)));
  const tone=v=>"rgb("+color.map(x=>Math.min(255,Math.round(x*v))).join(",")+")";
  ctx.save();
  const drawn=patterns[id];
  // A wide swatch shows a strip of a drawn finish in its true proportions.
  if (drawn) {const s=Math.max(canvas.width,canvas.height)/512;ctx.scale(s,s);if(canvas.width!==canvas.height)ctx.translate(0,-(drawn.from??0));}
  else ctx.scale(canvas.width/512,canvas.height/512);
  rect(tone(.9),0,0,512,512);
  if (drawn) {
    drawn.base(tools);drawn.lit?.(tools);
  } else if (id==="flag") {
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
  // Only the atlas finishes change once skins.webp has arrived.
  const key=paint.id+(!!atlas && paint.tile>=4);
  const hit=cache.get(key);
  if(hit) {hit.refs++;return hit;}
  const make=size=>{const c=document.createElement("canvas");c.width=c.height=size;return c;};
  const size=paint.detail??512,tile=make(1024),surface=make(size);
  drawFinish(tile,paint,atlas);
  const ctx=surface.getContext("2d");
  ctx.drawImage(tile,0,0,size,size);
  const image=ctx.getImageData(0,0,size,size), data=image.data;
  // R height for bump mapping, G roughness, B metalness.
  for(let i=0;i<data.length;i+=4) {
    const l=(data[i]*.29+data[i+1]*.59+data[i+2]*.12)/255;
    const metal=l>(paint.inlay??1) ? 1 : paint.metal??.15;
    data[i]=72+142*l;
    data[i+1]=Math.max(45,182-70*metal-85*l);
    data[i+2]=Math.min(255,metal*231+l*22);
  }
  ctx.putImageData(image,0,0);
  const ink=new THREE.CanvasTexture(tile),pbr=new THREE.CanvasTexture(surface);
  ink.colorSpace=THREE.SRGBColorSpace;
  let glow=null;
  if(paint.glow) {
    // As sharp as the paint: on a lit line this is the map the eye sees.
    const lines=make(1024);
    if(drawGlow(lines,paint)) {glow=new THREE.CanvasTexture(lines);glow.colorSpace=THREE.SRGBColorSpace;}
  }
  for(const t of [ink,pbr,glow]) if(t) {t.wrapS=t.wrapT=THREE.RepeatWrapping;filter(t);}
  const maps={ink,pbr,glow,refs:1,dispose(){
    if(--maps.refs) return;
    cache.delete(key);ink.dispose();pbr.dispose();glow?.dispose();
  }};
  cache.set(key,maps);
  return maps;
}
