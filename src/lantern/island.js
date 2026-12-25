import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { rimLight } from "../pbr-craft.js";
import { paper, sun } from "./light.js";
import { createAsset } from "./lamp.js";
import { steps, turnsTo } from "./board.js";

// The same six-aperture Sculta casting as the Breakwater signal light.
// scripts/lantern.mjs checks the binary layout at build time.
function lens(){
 const bytes=Uint8Array.from(atob(__LANTERN_LENS__),c=>c.charCodeAt(0)).buffer;
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(new Float32Array(bytes,0,3072),3));
 g.setAttribute('normal',new T.BufferAttribute(new Float32Array(bytes,12288,3072),3));
 g.setIndex(new T.BufferAttribute(new Uint16Array(bytes,24576,3144),1));
 return g;
}
const half=Math.PI*.5;
const tones=[
 ['#0c2940','#186575','#2c8990','#a6fded','#ffce77'],
 ['#124059','#267e82','#349c96','#d6fff3','#ffe192'],
 ['#382731','#9e4d43','#ca7051','#ffdfbb','#fff3af']
];

// Geometry is shared between all tiles. Each batch uses one draw call,
// including the moving filaments. No per-frame geometry or material churn.
export function island(root, layout, high, detail) {
 const {size,world,spring,solved}=layout;
 const [navy,ceramic,jade,ice,honey]=tones[world];
 const litGold=0xffbf4c, steel=0x388284;
 const bronze=0xbc7139,gold=0xffc367;
 const box=new T.BoxGeometry(), bevel=new RoundedBoxGeometry(1,1,1,high?2:1,.095),cap=new RoundedBoxGeometry(1,1,1,1,.068);
 const coin=new T.CylinderGeometry(1,1,1,24), jewel=new T.OctahedronGeometry(),pollen=new T.SphereGeometry(1,10,8),leaf=new T.SphereGeometry(1,8,5);
 const rim=new T.TorusGeometry(1,.055,6,40).rotateX(half);
 const iris=lens();
 const mats=[
 new T.MeshStandardMaterial({roughness:.4,metalness:.06}),
 new T.MeshStandardMaterial({roughness:.28,metalness:.32}),
 new T.MeshBasicMaterial(),
 new T.MeshBasicMaterial({transparent:true,opacity:.24,depthWrite:false,blending:T.AdditiveBlending}),
 ];
 detail(mats[0],"plaster",{scale:2.1,bump:.23,cavity:.4,rough:.6});
 rimLight(mats[0],{sun,tint:honey,strength:.34,power:3,shadowed:false});
 detail(mats[1],"steel",{bump:.09,cavity:.24,rough:.4});
 const batches=new Map(), v=new T.Object3D();
 const pieces=[];
 function piece(geo,mat,color,x,y,z,w,h,d,ry=0,rz=0,rx=0,tile=-1,on=color){
   const key=geo.id*4+mat;
   if(!batches.has(key))batches.set(key,{geo,mat,n:0});
   const b=batches.get(key);
   v.position.set(x,y,z);v.scale.set(w,h,d);v.rotation.set(rx,ry,rz,'YXZ');v.updateMatrix();
   // Only powered filaments and jewels cross the bloom threshold.
   const powered=new T.Color(on);
   if(mat===2&&tile>=0&&color!==on)powered.multiplyScalar(3.15);
   pieces.push({b,at:b.n++,off:new T.Color(color),on:powered,local:v.matrix.clone(),tile});
 }
 const slab=(geo,m,c,y,w,h)=>piece(geo,m,c,0,y,0,w,h,w);
 slab(bevel,0,navy,-.38,size+.29,.53);
 slab(bevel,1,bronze,-.282,size+.32,.107);
 slab(bevel,1,gold,-.228,size+.34,.035);
 slab(bevel,0,navy,-.115,size+.24,.21);
 slab(cap,1,gold,-.015,size+.22,.05);
 slab(cap,0,navy,.005,size+.14,.05);
 for(const sign of [-1,1]){
   for(let i=1;i<size;i++){
     const p=i-size/2, side=sign*(size*.5+.055);
     for(const [x,z] of [[p,side],[side,p]])piece(box,2,honey,x,.011,z,.064,.037,.064,half/2);
   }
   for(const sign2 of [-1,1]){
     const x=sign*(size*.5+.008),z=sign2*(size*.5+.008);
     piece(coin,1,bronze,x,.055,z,.098,.072,.098);
     piece(coin,1,gold,x,.093,z,.087,.038,.087);
     piece(jewel,2,honey,x,.147,z,.061,.074,.061);
   }
 }
 // All moving pieces are defined facing north. A positive turn of the
 // puzzle is clockwise as seen from +Y, hence the negative Y rotation.
 const cells=solved.map((mask,i)=>{
   const x=i%size-(size-1)/2,z=Math.floor(i/size)-(size-1)/2;
   const cell={x,z,matrix:new T.Matrix4(),mask,angle:0,to:0,lift:0,lit:false};
   const fixed=(g,m,c,y,w,h)=>piece(g,m,c,x,y,z,w,h,w);
   fixed(bevel,0,navy,.064,.957,.128);
   fixed(bevel,1,bronze,.105,.95,.071);
   fixed(bevel,1,gold,.136,.939,.036);
   fixed(bevel,0,ceramic,.151,.91,.048);
   fixed(cap,0,navy,.173,.863,.018);
   piece(cap,0,jade,0,.183,0,.842,.016,.842,0,0,0,i,ceramic);
   const pin=(g,m,c,y,w,h,on=c,rot=0)=>piece(g,m,c,0,y,0,w,h,w,rot,0,0,i,on);
   const end=steps.includes(mask);
   for(let n=0;n<4;n++){
     const a=-n*half;
     const spoke=(g,m,c,h,d,w,length,on=c)=>piece(g,m,c,-Math.sin(a)*d,h,-Math.cos(a)*d,w,.018,length,a,0,0,i,on);
     if(mask & steps[n]){
       spoke(box,1,bronze,.202,.248,.226,.495,gold);
       spoke(box,0,navy,.215,.248,.19,.498);
       spoke(box,2,steel,.226,.248,.104,.5,litGold);
       spoke(box,2,0x6698a3,.23,.248,.045,.5,0xfffee3);
       spoke(box,3,0,.244,.248,.20,.5,0xffad2c);
     }
     const corner=(.335),px=(n%2===0?-1:1)*corner,pz=n<2?corner:-corner;
     piece(box,1,gold,px,.199,pz,.045,.019,.045,half/2,0,0,i);
   }
   pin(coin,1,bronze,.211,.14,.032,gold);
   pin(coin,0,navy,.232,.118,.022);
   pin(coin,2,steel,.244,.081,.012,litGold);
   pin(coin,2,0x84abac,.254,.047,.013,0xfffee3);
   if(end||i===spring){
     const r=i===spring?.234:.187;
     pin(coin,1,bronze,.239,r,.067,gold);
     pin(coin,2,0x143c50,.276,r*.9,.021,honey);
     if(i===spring){
       const lamp=createAsset(honey,iris);
       const panes=lamp.getObjectByName("lamp-glow"),body=lamp.getObjectByName("lamp-body").material;
       panes.material.dispose();
       panes.material=paper(detail);
       detail(body,"wood",{project:"position.xy + position.z * vec2(.6,.18)",scale:4,bump:.22,cavity:.35});
       rimLight(body,{sun,tint:honey,strength:.54,shadowed:false});
       lamp.position.set(x,.28,z);
       lamp.traverse(part=>{ if(part.isMesh){ part.castShadow=part.name!=="lamp-glow";part.receiveShadow=part.castShadow; } });
       root.add(lamp);
     }else{
       pin(iris,1,0xb89764,.294,r,.125,gold);
       pin(rim,1,gold,.306,r*.89,r*.89);
       for(let n=0;n<6;n++){
         const a=n*Math.PI/3;
         piece(leaf,0,0xb4dcd7,Math.sin(a)*.093,.346,Math.cos(a)*.093,.045,.037,.095,a,0,-.57,i,0xffa391);
       }
       pin(jewel,2,ice,.398,.08,.128,0xffffc1);
     }
     pin(pollen,3,0,i===spring?.444:.403,.22,.21,honey);
   }
   return cell;
 });
 for(const b of batches.values()){
   b.mesh=new T.InstancedMesh(b.geo,mats[b.mat],b.n); b.mesh.frustumCulled=false;
   b.mesh.receiveShadow=b.mat===0;b.mesh.castShadow=b.mat<2;
   root.add(b.mesh);
 }
 const fixed=pieces.filter(p=>p.tile<0),moving=pieces.filter(p=>p.tile>=0),tmp=new T.Matrix4();
 for (const p of fixed){p.b.mesh.setMatrixAt(p.at,p.local);p.b.mesh.setColorAt(p.at,p.off)}
 function update(positions,powered,animated){
   for(let i=0;i<cells.length;i++){
     const c=cells[i],mask=positions[i];
     if(!animated)c.to=c.angle=-half*turnsTo(solved[i],mask);
     else if(mask!==c.mask){
       let n=turnsTo(c.mask,mask);
       if(n===3)n=-1;
       c.to-=n*half;
       c.lift=.085;
     }
     if(animated&&!c.lit&&powered.has(i))c.lift=.12;
     c.mask=mask;c.lit=powered.has(i);
   }
   for(const p of moving)p.b.mesh.setColorAt(p.at,cells[p.tile].lit?p.on:p.off);
   for(const b of batches.values())b.mesh.instanceColor.needsUpdate=true;
   tick(0,true)
 }
 function tick(dt,force=false){
   let dirty=force;
   for(const c of cells){
     if(c.angle!==c.to||c.lift>0){
       c.angle+=(c.to-c.angle)*(1-Math.exp(-19*dt));c.lift*=Math.exp(-7*dt);
       if(Math.abs(c.to-c.angle)<.001)c.angle=c.to;
       if(c.lift<.001)c.lift=0;
       dirty=true;
     }
     c.matrix.makeRotationY(c.angle).setPosition(c.x,c.lift,c.z);
   }
   if(!dirty)return;
   for(const p of moving)p.b.mesh.setMatrixAt(p.at,tmp.multiplyMatrices(cells[p.tile].matrix,p.local));
   for(const b of batches.values())b.mesh.instanceMatrix.needsUpdate=true;
 }
 return {update,tick};
}
