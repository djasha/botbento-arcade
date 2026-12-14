import * as T from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

// The spring's garden lamp: a six-sided paper lantern under two patinated
// roofs. The Sculta six-aperture lens is the roof oculus, lit from below, so
// the lamp reads as a glowing ring of six lights from the board camera.
// Y up, feet at y=0, 0.598 tall, within 0.235 of the axis. Three draws.

const TAU=Math.PI*2, SIX=Math.PI/3;
const rgb=h=>{const c=new T.Color(h);return [c.r,c.g,c.b];};
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const sat=x=>x<0?0:x>1?1:x;
const smooth=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);};
const noise=(a,b)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s);};
// 1 on the six corners (multiples of 60 degrees), 0 at the middle of a face.
const corner=th=>Math.abs((((th%SIX)+SIX)%SIX)-SIX/2)/(SIX/2);

// Collects triangles for one draw. Drops zero-area faces and repairs normals.
class Bucket{
 constructor(){this.p=[];this.n=[];this.c=[];}
 add(geo,color,matrix){
  const g=geo.index?geo.toNonIndexed():geo.clone();
  if(!g.attributes.normal)g.computeVertexNormals();
  const own=g.attributes.color, L=g.attributes.position.clone();
  if(matrix)g.applyMatrix4(matrix);
  const P=g.attributes.position,N=g.attributes.normal;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),f=new T.Vector3(),n=new T.Vector3();
  for(let i=0;i<P.count-2;i+=3){
   a.fromBufferAttribute(P,i);b.fromBufferAttribute(P,i+1);c.fromBufferAttribute(P,i+2);
   f.subVectors(b,a).cross(n.subVectors(c,a));
   const area=f.length();
   if(!(area>1e-10))continue;
   f.divideScalar(area);
   for(let k=i;k<i+3;k++){
    this.p.push(P.getX(k),P.getY(k),P.getZ(k));
    n.fromBufferAttribute(N,k);
    const len=n.length();
    if(len>1e-6&&Number.isFinite(len))n.divideScalar(len);else n.copy(f);
    this.n.push(n.x,n.y,n.z);
    const col=own?[own.getX(k),own.getY(k),own.getZ(k)]
     :typeof color==='function'?color(L.getX(k),L.getY(k),L.getZ(k)):color;
    this.c.push(sat(col[0]),sat(col[1]),sat(col[2]));
   }
  }
  g.dispose();
  return this;
 }
 mesh(name,material){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
  g.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
  const out=mergeVertices(g,1e-5);
  g.dispose();
  out.computeBoundingSphere();out.computeBoundingBox();
  const m=new T.Mesh(out,material);
  m.name=name;
  return m;
 }
}

// A grid of rows by columns. Rows run anticlockwise in the (radius, height)
// plane, so faces point outward. A row with brk repeats the one before it to
// make a hard edge. fn(row, u, out) writes x,y,z,r,g,b for u in 0..1.
function surf(rows,segs,fn,{flat=false,wrap=true}={}){
 const cols=wrap?segs:segs+1,pos=[],col=[],idx=[],o=[0,0,0,1,1,1];
 for(const row of rows)for(let j=0;j<cols;j++){
  fn(row,j/segs,o);
  pos.push(o[0],o[1],o[2]);col.push(sat(o[3]),sat(o[4]),sat(o[5]));
 }
 for(let i=0;i<rows.length-1;i++){
  if(rows[i+1].brk)continue;
  for(let j=0;j<segs;j++){
   const k=wrap?(j+1)%segs:j+1,a=i*cols+j,b=i*cols+k,c=(i+1)*cols+j,d=(i+1)*cols+k;
   idx.push(a,c,b,b,c,d);
  }
 }
 let g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new T.Float32BufferAttribute(col,3));
 g.setIndex(idx);
 if(flat)g=g.toNonIndexed();
 g.computeVertexNormals();
 return g;
}

// Profile entries are [radius, y, colour, hard]. scale(th,row) shapes the plan.
function lathe(profile,segs,scale,flat){
 const rows=[];
 for(const [r,y,c,hard] of profile){
  rows.push({r,y,c});
  if(hard)rows.push({r,y,c,brk:true});
 }
 return surf(rows,segs,(row,u,o)=>{
  const th=u*TAU,r=row.r*(scale?scale(th,row):1);
  o[0]=r*Math.cos(th);o[1]=row.y;o[2]=r*Math.sin(th);
  o[3]=row.c[0];o[4]=row.c[1];o[5]=row.c[2];
 },{flat});
}

// Curved roof: round at the crown, six-pointed at the eave, with the eave
// drawn in between the corners and the corners swept up.
function roofPoint(R,th,t,o){
 const k=corner(th),e=R.s+(1-R.s)*Math.pow(k,1.6);
 const r=(R.r0+(R.re-R.r0)*t)*(1+(e-1)*t);
 o[0]=r*Math.cos(th);o[2]=r*Math.sin(th);
 o[1]=R.y-R.h*(1-Math.pow(1-t,2.2))+R.lift*k*k*t*t*t;
 return o;
}

function roofShell(R,pal,segs,steps){
 const rows=[];
 for(let i=0;i<=4;i++)rows.push({t:i/4,side:0});
 rows.push({t:1,side:0,edge:1,brk:true},{t:1,side:1,edge:1});
 for(let i=steps;i>=0;i--)rows.push({t:i/steps,side:1,i,brk:i===steps});
 rows.push({t:0,side:1,inner:1,brk:true},{t:0,side:0,inner:1});
 return surf(rows,segs,(row,u,o)=>{
  const th=u*TAU,k=corner(th);
  roofPoint(R,th,row.t,o);
  if(!row.side)o[1]-=R.th;
  let c;
  if(row.edge)c=pal.gold;
  else if(row.inner||!row.side)c=pal.under;
  else{
   const t=row.t,grain=noise(Math.round(u*segs),row.i)-.5;
   c=mix(pal.jade,pal.deep,smooth(.1,.95,t));
   c=mix(c,pal.mint,(row.i%2?.2:0)+grain*.14);
   c=mix(c,pal.copper,Math.max(smooth(.72,1,k)*.75,smooth(.86,1,t)*.6));
  }
  o[3]=c[0];o[4]=c[1];o[5]=c[2];
 });
}

// A band of light let into a roof face, floated just above the tiles.
function roofSlit(R,face,half,t0,t1,hot,warm){
 const mid=face*SIX+SIX/2;
 return surf([{t:t1},{t:t0}],8,(row,u,o)=>{
  roofPoint(R,mid+(u*2-1)*half,row.t,o);
  o[1]+=.0055;
  const c=mix(hot,warm,Math.pow(Math.abs(u*2-1),1.5));
  o[3]=c[0];o[4]=c[1];o[5]=c[2];
 },{wrap:false});
}

// Square hip rib along a roof corner, rising to a small horn at the eave.
function hipRib(R,th,w,h,n){
 const tx=-Math.sin(th)*w/2,tz=Math.cos(th)*w/2,o=[0,0,0],rings=[],mids=[],pos=[];
 for(let i=0;i<=n;i++){
  const t=i/n,up=h*(1+1.5*t*t*t);
  roofPoint(R,th,t,o);
  const y0=o[1]-.003,y1=o[1]+up;
  rings.push([[o[0]-tx,y0,o[2]-tz],[o[0]-tx,y1,o[2]-tz],[o[0]+tx,y1,o[2]+tz],[o[0]+tx,y0,o[2]+tz]]);
  mids.push([o[0],(y0+y1)/2,o[2]]);
 }
 const tri=(a,b,c,m)=>{
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  const d=nx*((a[0]+b[0]+c[0])/3-m[0])+ny*((a[1]+b[1]+c[1])/3-m[1])+nz*((a[2]+b[2]+c[2])/3-m[2]);
  if(d<0)pos.push(...a,...c,...b);else pos.push(...a,...b,...c);
 };
 for(let i=0;i<n;i++){
  const A=rings[i],B=rings[i+1],m=mix(mids[i],mids[i+1],.5);
  for(let k=0;k<3;k++){tri(A[k],A[k+1],B[k],m);tri(A[k+1],B[k+1],B[k],m);}
 }
 const E=rings[n],m=mids[n-1];
 tri(E[0],E[1],E[2],m);tri(E[0],E[2],E[3],m);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.computeVertexNormals();
 return g;
}

/**
 * @param {T.ColorRepresentation} accent flame colour of the paper and lights
 * @param {T.BufferGeometry} iris Sculta six-hole lens: Y up, radius 1, half-thickness .085. Not modified.
 * @returns {T.Group} three meshes: lamp-body, lamp-metal, lamp-glow. Own geometry and materials.
 */
export function createAsset(accent='#ffb04e',iris){
 const flame=rgb(accent),cream=rgb('#fff1cf');
 const hot=mix(cream,flame,.22),warm=mix(cream,flame,.72),ember=mix(flame,rgb('#b5431c'),.35);
 const stone=rgb('#8f9a8f'),stoneLo=rgb('#5f6f69'),stoneHi=rgb('#b4bcac');
 const wood=rgb('#3a2620'),woodHi=rgb('#5a3a2b');
 const gold=rgb('#f2bf55'),goldLo=rgb('#c98f34');
 const pal={jade:rgb('#63b39b'),deep:rgb('#2c7f78'),mint:rgb('#a5dcc2'),copper:rgb('#bd7440'),under:rgb('#5b3a27'),gold};
 const body=new Bucket(),metal=new Bucket(),glow=new Bucket();
 const M=new T.Matrix4(),R4=new T.Matrix4();
 // Local +z points out of a face or corner at angle a; local x runs along it.
 const at=(a,r,y)=>M.makeTranslation(r*Math.cos(a),y,r*Math.sin(a)).multiply(R4.makeRotationY(Math.PI/2-a));
 const boxG=new T.BoxGeometry(1,1,1);
 const box=(bucket,color,a,r,y,w,h,d,dx=0)=>{
  at(a,r,y);
  if(dx)M.multiply(R4.makeTranslation(dx,0,0));
  bucket.add(boxG,color,M.multiply(R4.makeScale(w,h,d)));
 };

 // Lotus plinth and waisted stone stem.
 const lobes=(th,row)=>1+(row.r>.14&&row.y<.036?.11*(Math.abs(Math.cos(6*th))-.5):0);
 body.add(lathe([
  [.001,0,stoneLo],[.188,0,stoneLo,1],[.2,.007,stone],[.201,.019,stoneHi],[.188,.029,stoneHi],
  [.15,.0345,stone,1],[.112,.04,stoneLo],[.088,.058,stone],[.081,.078,stone],
  [.09,.098,stoneHi],[.118,.113,stone],[.15,.1205,stoneLo],
 ],48,lobes));
 metal.add(lathe([[.079,.064,goldLo,1],[.091,.064,gold,1],[.091,.073,gold,1],[.079,.073,goldLo]],24));
 // Six-sided deck with a gold edge and a ring of light let into it.
 body.add(lathe([[.001,.12,stoneLo],[.186,.12,stoneLo,1],[.186,.133,stone,1],[.001,.133,stoneHi]],6,null,true));
 metal.add(lathe([[.15,.133,goldLo,1],[.19,.133,goldLo,1],[.19,.1405,gold,1],[.15,.1405,gold]],6,null,true));
 glow.add(lathe([[.146,.1418,warm],[.136,.1418,hot],[.126,.1418,warm]],36));
 body.add(lathe([[.152,.1405,stone],[.001,.1405,stoneHi]],6,null,true));

 // Fire box: corner posts, rails, paper panes, lattice and moon windows.
 const boxR=.118,apo=boxR*Math.cos(SIX/2),y0=.14,y1=.335,ym=(y0+y1)/2;
 const pane=new T.PlaneGeometry(boxR-.012,y1-y0-.028,4,4);
 const moon=new T.TorusGeometry(.031,.0042,5,18);
 const paper=(x,y)=>mix(mix(hot,warm,sat(Math.hypot(x/.05,(y+.012)/.075))),ember,sat(-y/.09-.45)*.5);
 for(let k=0;k<6;k++){
  const ca=k*SIX,fa=ca+SIX/2;
  box(body,wood,ca,boxR,ym,.02,y1-y0,.02);
  box(metal,gold,ca,boxR,y0+.004,.025,.008,.025);
  box(metal,gold,ca,boxR,y1-.004,.025,.008,.025);
  box(body,woodHi,fa,apo-.002,y0+.007,boxR,.014,.014);
  box(body,woodHi,fa,apo-.002,y1-.007,boxR,.014,.014);
  glow.add(pane,paper,at(fa,apo-.006,ym));
  if(k%2){
   metal.add(moon,gold,at(fa,apo-.003,ym-.004));
   box(body,wood,fa,apo-.004,y1-.04,boxR-.012,.005,.005);
  }else{
   box(body,wood,fa,apo-.004,ym,.005,y1-y0-.028,.005,-.02);
   box(body,wood,fa,apo-.004,ym,.005,y1-y0-.028,.005,.02);
   box(body,wood,fa,apo-.004,y1-.052,boxR-.012,.005,.005);
   box(body,wood,fa,apo-.004,y0+.04,boxR-.012,.005,.005);
  }
 }
 // Stepped cornice that carries the lower roof.
 body.add(lathe([[.001,.335,wood],[.127,.335,wood,1],[.127,.349,woodHi,1],[.001,.349,wood]],6,null,true));
 metal.add(lathe([[.001,.349,goldLo],[.14,.349,goldLo,1],[.14,.36,gold,1],[.001,.36,goldLo]],6,null,true));

 // Lower roof, its hips, light slits and corner drops.
 const low={r0:.1,re:.232,y:.4,h:.065,lift:.028,s:.8,th:.008};
 metal.add(roofShell(low,pal,48,8));
 const drop=new T.OctahedronGeometry(.0105,1),o=[0,0,0];
 for(let k=0;k<6;k++){
  metal.add(hipRib(low,k*SIX,.011,.006,8),gold);
  glow.add(roofSlit(low,k,.2,.36,.47,hot,warm));
  glow.add(roofSlit(low,k,.3,.6,.72,hot,warm));
  roofPoint(low,k*SIX,.94,o);
  box(metal,goldLo,k*SIX,.222,o[1]-.016,.003,.018,.003);
  glow.add(drop,(x,y)=>mix(warm,hot,sat(.5+y*40)),at(k*SIX,.222,o[1]-.036).multiply(R4.makeScale(1,1.4,1)));
 }

 // Clerestory lantern between the roofs.
 metal.add(lathe([[.092,.396,goldLo],[.108,.397,gold],[.112,.402,gold],[.106,.407,gold],[.094,.408,goldLo]],24));
 glow.add(lathe([[.1,.404,ember,1],[.1,.42,hot],[.1,.462,warm]],6,null,true));
 for(let k=0;k<6;k++)box(metal,gold,k*SIX,.1,.433,.009,.058,.009);

 // Upper roof with a slit of light on each face.
 const top={r0:.08,re:.156,y:.492,h:.05,lift:.02,s:.8,th:.007};
 metal.add(roofShell(top,pal,48,6));
 for(let k=0;k<6;k++){
  metal.add(hipRib(top,k*SIX,.009,.005,6),gold);
  glow.add(roofSlit(top,k,.26,.5,.66,hot,warm));
 }

 // Oculus: the Sculta lens in a gold collar over a bright disc.
 metal.add(lathe([[.06,.488,goldLo,1],[.085,.488,goldLo,1],[.085,.4996,gold,1],[.06,.4996,gold,1],[.06,.488,goldLo]],36));
 glow.add(lathe([[.062,.4955,warm],[.03,.4955,hot],[.001,.4955,hot]],24));
 if(iris)metal.add(iris,gold,M.makeTranslation(0,.506,0).multiply(R4.makeScale(.075,.075,.075)));

 // Finial: collar, a ring of light, lotus bud and spire.
 metal.add(lathe([
  [.001,.5122,goldLo],[.022,.5122,goldLo,1],[.022,.518,gold],[.013,.522,gold],[.008,.531,goldLo],
  [.012,.538,gold],[.021,.546,gold],[.024,.555,gold],[.02,.565,gold],[.011,.576,goldLo],
  [.0045,.588,gold],[.001,.598,gold],
 ],12,th=>1+.05*Math.cos(6*th)));
 glow.add(lathe([[.0095,.524,warm,1],[.012,.524,hot],[.012,.53,hot,1],[.0095,.53,warm]],12));

 boxG.dispose();pane.dispose();moon.dispose();drop.dispose();

 const group=new T.Group();
 group.name='lantern-lamp';
 group.add(
  body.mesh('lamp-body',new T.MeshStandardMaterial({name:'lamp-body',vertexColors:true,roughness:.78,metalness:.02})),
  metal.mesh('lamp-metal',new T.MeshStandardMaterial({name:'lamp-metal',vertexColors:true,roughness:.32,metalness:.34})),
  glow.mesh('lamp-glow',new T.MeshBasicMaterial({name:'lamp-glow',vertexColors:true})),
 );
 group.userData={kind:'lantern-lamp',height:.598,radius:.235};
 return group;
}
