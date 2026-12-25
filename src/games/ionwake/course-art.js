import * as T from "three";
import { channel, slope } from "./sky.js";
import { gates, LENGTH } from "./race.js";

const PI=Math.PI, tau=PI*2, rust=0xea5534, chalk=0xf2e4c9, ink=0x283744, nickel=0x827b74;
const cube=new T.BoxGeometry(),tube=new T.CylinderGeometry(1,1,1,9);
const common=new T.Color(),matrix=new T.Matrix4(),v=new T.Vector3(),normal=new T.Matrix3(),quat=new T.Quaternion();
const flat=new T.Vector3(0,1,0);

// Batch the service pylons and illuminated markings into one mesh per finish
// per stretch, so the phone only draws the nearest sections of the course.
function hardware(){
 const solid=[],lit=[];
 function add(g,x,y,z,sx,sy,sz,color,light=false,rotation=0){
  const b=light?lit:solid;
  if(!b.length)b.push([],[],[],[]);
  const [pos,nor,col,index]=b;
  const start=pos.length/3;
  matrix.compose(v.set(x,y,z),rotation?.isQuaternion?rotation:quat.setFromAxisAngle(new T.Vector3(0,0,1),rotation),new T.Vector3(sx,sy,sz));
  normal.getNormalMatrix(matrix);
  const c=common.set(color);
  for(let i=0;i<g.attributes.position.count;i++){
   v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(matrix);pos.push(v.x,v.y,v.z);
   v.fromBufferAttribute(g.attributes.normal,i).applyNormalMatrix(normal);nor.push(v.x,v.y,v.z);
   col.push(c.r,c.g,c.b);
  }
  const source=g.index?.array;
  if(source)for(const j of source) index.push(start+j);
  else for(let j=0;j<g.attributes.position.count;j++)index.push(start+j);
 }
 function build(parent,paints){
  for(const [batch,m] of [[solid,paints.shell],[lit,paints.light]]){
    if(!batch.length)continue;
    const [p,n,c,i]=batch,g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(p,3));
    g.setAttribute("normal",new T.Float32BufferAttribute(n,3));
    g.setAttribute("color",new T.Float32BufferAttribute(c,3));
    g.setIndex(i);
    const part=new T.Mesh(g,m);
    part.castShadow=part.receiveShadow=m===paints.shell;
    parent.add(part);
  }
 }
 return {
  add, build, rect:(...p)=>add(cube,...p),
  pole:(x,y,z,r,h,tint,glow)=>add(tube,x,y,z,r,h,r,tint,glow),
  arc(x,y,z,r,t,from,angle,color,glow=false,segments=32){
    const g=new T.TorusGeometry(r,t,6,segments,angle);
    add(g,x,y,z,1,1,1,color,glow,from);g.dispose();
  }
 };
}

function gate(b,g,level){
 for(const gold of [false,true]){
   const x=gold?g.gold:g.blue;
   const radius=(gold?level.gold:level.blue)+.72;
   const tint=gold?0xffb523:0x29eaff;
   const edge=gold?0xb24c0c:0x006a86;
   b.arc(x,1.32,0,radius,.42,-.16,PI+.32,edge);
   b.arc(x,1.32,.37,radius,.16,-.16,PI+.32,tint,true);
   b.arc(x,1.32,.18,radius+.42,.077,.28,2.58,chalk);
   if(gold)b.arc(x,1.32,.12,radius+.71,.115,.70,1.74,tint,true);
   for(const side of [-1,1]){
     const dx=x+side*radius;
     b.pole(dx,.45,0,.75,1.3,ink);
     b.pole(dx,1.16,0,.58,.20,tint,true);
     for(let i=0;i<2;i++)b.rect(x+side*(radius-.73-i*.4),1.5,.35,.14,.74,.08,tint,true,-side*.31);
   }
   b.rect(x,.065,0,2*radius-.7,.065,.22,tint,true);
   for(let i=-1;i<=1;i++)b.rect(x+i*.59,1.32+radius,.5,.38,.22,.1,ink);
 }
}

function ring(b,finish,angle=0){
 const r=34;
 b.arc(0,3,0,r,2.0,-.2,PI+.4,ink,false,54);
 b.arc(0,3,1.92,r,.29,-.1,PI+.2,finish?0xffca37:0x86eaff,true,54);
 for(let i=0;i<=24;i++){
   const a=PI*i/24,x=Math.cos(a),y=Math.sin(a);
   b.rect(x*(r+1),3+y*(r+1),0,4.38,3.3,4,i%4===0?rust:chalk,false,a);
   b.rect(x*(r+2),3+y*(r+2),2.07,2.18,2.45,.13,i%4===0?chalk:ink,false,a);
   b.rect(x*(r-1.53),3+y*(r-1.53),1.65,.4,2.7,.28,0xffe7b4,true,a);
   if(i%3===1)b.rect(x*(r+5),3+y*(r+5),0,6.8,.29,.28,ink,false,a);
 }
 for(const q of [-1,1]){
   b.rect(q*32,4,1,5,9,6,ink);b.rect(q*31,5,4.1,1.3,5,.1,rust);
 }
 if(finish)for(let i=-15;i<=15;i++)for(let j=0;j<3;j++){
   b.rect(i*1.5,.065,j*1.5,1.5,.08,1.5,(i+j)%2?0x18252b:chalk);
 }
}

// A local guide sign in 3D. The light stays high above the flight path.
function pennant(b,x,y,z,side,tall){
 b.pole(x,y+tall*.5,z,.105,tall,ink);
 b.rect(x-side*1.7,y+tall-4.6,z,3.12,9,.11,rust);
 b.rect(x-side*1.7,y+tall-1,z+.12,3.12,1.25,.12,ink);
 for(let i=0;i<3;i++)for(const k of [-1,1]){
   b.rect(x-side*1.7+k*.52,y+tall-3.4-i*1.37,z+.12,1.32,.39,.14,chalk,false,-k*.59);
 }
 b.rect(x-side*1.70,y+tall-8.1,z+.14,2.9,.27,.12,chalk);
 b.pole(x,y+tall+.27,z,.17,.85,0xffd7a1,true);
}

function observatory(b){
 b.pole(0,7,0,26,14,ink);b.pole(0,15,0,28,5,chalk);
 b.pole(0,18,0,27,1.4,0x81f4ff,true);
 const dome=new T.SphereGeometry(26,36,14,0,tau,0,PI/2);
 b.add(dome,0,18.6,0,1,1,1,0xbbb9ac);dome.dispose();
 for(let i=0;i<12;i++){
  const a=i*tau/12;
  b.pole(Math.cos(a)*27,13,Math.sin(a)*27,1,28,i%2?chalk:rust);
 }
 b.pole(0,51,0,.46,15,ink);b.pole(0,58.7,0,.73,1.7,0xff482f,true);
 for(let i=0;i<3;i++)b.arc(0,30,-3-i*4,37+i*3,1.26,0,tau,i%2?ink:chalk,false,48);
}
function billboard(b,side,d,h){
 const x=side*(d%2?38:31);
 b.pole(x,h*.5,0,.81,h,ink);
 b.pole(x,h*.7,0,1.25,h*.34,chalk);
 b.pole(x,h*.59,0,1.29,1.46,rust);
 b.rect(x,h,0,4,3,4,ink);b.rect(x,h+.45,2.1,2.9,.64,.14,0xfcbea4,true);
 b.rect(x-side*4,h-1.3,0,9,.45,.58,chalk);
 b.rect(x-side*7.7,h-3.35,0,.19,3.97,.21,ink);
}

export function createCourse(scene,level,quality){
 const materials={shell:new T.MeshStandardMaterial({vertexColors:true,roughness:.61,metalness:.24}),light:new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})};
 const sections=[];
 function place(at,x,draw,followBend=true){
   const b=hardware();draw(b);
   const group=new T.Group();b.build(group,materials);
   group.position.set(channel(at)+x,0,-at);
   if(followBend)group.rotation.y=-Math.atan(slope(at));
   scene.add(group);sections.push({group,at,far:Math.abs(x)>55});
 }
 // The two choices share a scoring plane at z = -distance, even on bends.
 for(const g of gates)place(g.d,0,b=>gate(b,g,level),false);
 for(let begin=-72;begin<LENGTH+260;begin+=288){
   const b=hardware();
   for(let i=0;i<12;i++){
     const d=begin+i*24;
     for(const side of [-1,1]){
       const x=channel(d)+side*24.8;
       b.pole(x,.15,-d,.8,.75,ink);
       b.pole(x,.64,-d,.50,.29,side===-1?0xfe6946:0xc7fbff,true);
       if(i%3===1){
         b.pole(x,1.52,-d,.105,1.7,ink);
         b.pole(x,2.45,-d,.17,.4,0xffe896,true);
       }
       if(i===4||i===10)pennant(b,x+side*4,0,-d,side,14+(i%3)*1.5);
     }
   }
   const group=new T.Group();b.build(group,materials);scene.add(group);
   sections.push({at:begin+144,group,chunk:true});
 }
 for(const d of [78,1935,3970,LENGTH])place(d,0,b=>ring(b,d===LENGTH));
 for(let i=0;i<17;i++){
   const side=i%2?1:-1;
   place(150+i*356,0,b=>billboard(b,side,i,17+(i*11)%27));
 }
 for(const [d,x] of [[4130,-108],[4510,90],[5110,-87],[5630,95],[6090,-49]])place(d,x,observatory);
 return d=>{
   for(const {group,at,chunk,far} of sections){
     group.visible=at-d>-(chunk?182:44) && at-d<(far?1060:chunk?610:quality==="high"?520:388);
   }
 };
}
