import * as T from "three";
import { channel, rng } from "./sky.js";

const cliffs=`
uniform vec3 sun;
uniform sampler2D field;
varying vec3 point;
varying vec3 shade;
float noise2(vec2 p){return texture2D(field,p/256.,-.45).r;}
float fb(vec2 p){return noise2(p)*.48+noise2(p*2.27+12.)*.32+noise2(p*5.53+5.)*.2;}
void main(){
 vec3 n=normalize(cross(dFdx(point),dFdy(point)));
 vec2 uv=vec2(dot(point.xz,vec2(.65,.46)),point.y);
 float wind=fb(uv*.16);
 float p=uv.y+.83*wind+2.3*sin(uv.x*.029)+uv.x*.04;
 float strata=noise2(vec2(p*.74,shade.g*4.));
 float seams=smoothstep(.72,.79,noise2(vec2(4.,p*1.75)));
 float grit=fb(uv*vec2(3.,2.1));
 float fissure=fb(uv*vec2(1.4,.083)+wind);
 vec3 red=mix(vec3(.24,.026,.013),vec3(.83,.20,.059),.08+.92*strata);
 red=mix(red,vec3(.9,.38,.12),.38*smoothstep(.43,.62,sin(p*.29)+.22*wind));
 red*=shade.r*(.22+.43*grit+.64*fissure)*(1.-.43*seams);
 float ledge=smoothstep(.12,.76,n.y);
 red=mix(red,vec3(.9,.52,.31),ledge*.63);
 float damp=1.-smoothstep(.2,2.65,point.y+wind*.44);
 red=mix(red,vec3(.068,.047,.052),damp*.83);
 vec3 bounce=vec3(.29,.17,.13)*max(0.,-n.y)+vec3(.03,.19,.20)*exp(-.36*max(0.,point.y));
 float light=smoothstep(-.11,.81,dot(n,sun)+.12*(wind-.5));
 vec3 col=red*(vec3(.21,.27,.45)+light*vec3(1.63,1.34,.85)+bounce);
 col*=.86+.2*shade.b;
 float dist=distance(point,cameraPosition);
 vec3 haze=mix(vec3(.97,.62,.40),vec3(.40,.61,.84),smoothstep(.01,.4,(point.y-5.)/dist));
 col=mix(col,haze,1.-exp(-.000013*dist*dist*(.48+.29*shade.g)));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

function formation(random,low){
 const xyz=[],rgb=[],indices=[];
 function rock(x,d,radius,depth,h,type=0){
   const sides=low?9:14, base=xyz.length/3;
   const layers=type===1 ? [0,.05,.17,.22,.4,.55,.65,.74,.8,.9,.93,1] : [0,.065,.18,.35,.48,.54,.64,.8,.84,.95,1];
   const trim=type===1 ? [1.24,1.1,.9,.81,.72,.57,.52,.56,.57,.595,.52,.32] :
    [1.29,1.04,.92,.82,.83,.77,.79,.68,.72,.7,.46];
   const tilt=(random()-.5)*.5,lean=(random()-.5)*.46,phase=random()*6.28;
   const silhouette=Array.from({length:sides},()=>.78+random()*.39);
   const color=.76+random()*.39,noise=random();
   for(let j=0;j<layers.length;j++){
     const height=layers[j],width=trim[j]*(.94+.12*random());
     for(let k=0;k<sides;k++){
       const a=phase+k*6.283185/sides;
       const s=width*silhouette[k]*(.925+random()*.15);
       const y=height+.026*Math.sin(2*a+noise*6.28)+.024*(random()-.5);
       xyz.push(x+radius*(s*Math.cos(a)+height*lean),y*(h+4)-4,-d+depth*(s*Math.sin(a)+height*tilt));
       rgb.push(color,noise,.62+.38*height+(j===4||j===7?-.2:0));
       if(j){
         const a0=base+(j-1)*sides+k,b=base+(j-1)*sides+(k+1)%sides;
         indices.push(a0,a0+sides,b,b,a0+sides,b+sides);
       }
     }
   }
   const top=base+(layers.length-1)*sides;
   for(let k=1;k<sides-1;k++) indices.push(top,top+k+1,top+k);
 }
 function mesh(material){
   const g=new T.BufferGeometry();
   g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
   g.setAttribute("color",new T.Float32BufferAttribute(rgb,3));g.setIndex(indices);g.computeBoundingSphere();
   return new T.Mesh(g,material);
 }
 return {rock,mesh};
}

export function canyon(scene,atmos,quality){
 const low=quality==="low";
 const material=new T.ShaderMaterial({
  vertexColors:true,uniforms:{field:{value:atmos.field},sun:{value:atmos.sun}},
  vertexShader:`varying vec3 point;varying vec3 shade;
  void main(){point=position;shade=color;gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`,
  fragmentShader:cliffs,
 });
 const chunks=[];
 for(let start=-300;start<=6900;start+=300){
   const random=rng(31000+start),{rock,mesh}=formation(random,low);
   for(const side of [-1,1]){
     // Undercut terraces along the course, then fins and mesas at larger scale.
     for(let i=0;i<18;i++){
        const d=start+(i+random())*300/18, w=5+random()*9;
        const edge=34+8*Math.sin(d*.023)+random()*14;
        rock(channel(d)+side*(edge+1.28*w),d,w,8+random()*6,1.4+random()**2*11);
     }
     for(let i=0;i<8;i++){
       const d=start+(i+random()*.7)*37.5;
       const tight=d>1820&&d<3950;
       const far=d>4030;
       const r=9+random()*20,depth=14+random()*17,spread=4+random()*(tight?8:far?92:64);
       const x=channel(d)+side*(32+1.42*r+depth*.36+spread);
       const h=12+random()**2*(tight?145:far?64:99);
       rock(x,d,r,depth,h*(side>0&&d<520?.42:1),i%2);
       if(h>40)rock(x+side*6,d+14,8+random()*10,9+random()*7,h*(side>0&&d<520?.32:.74),1);
     }
     for(let i=0;i<5;i++){
       const d=start+(i+random())*60;
       rock(channel(d)+side*(149+random()*156),d,34+random()*46,35+random()*39,34+random()*(side>0&&d<650?37:127),i%2);
     }
     for(let i=0;i<5;i++){
       const d=start+(i+random())*60;
       rock(channel(d)+side*(390+random()*195),d,60+random()*77,60+random()*80,97+random()*185);
     }
   }
   if(start===0){
     const landmarks=[[-68,92,23,24,85],[-92,147,22,25,128],[-103,170,46,25,66],
       [86,237,31,23,34],[76,266,16,19,46],[64,126,15,15,21],[-43,64,9,12,28],[-56,76,10,15,40]];
     for(const [x,d,r,z,h] of landmarks)rock(channel(d)+x,d,r,z,h,1);
   }
   const part=mesh(material);part.renderOrder=1;scene.add(part);chunks.push({part,start});
 }
 return d=>{
   for(const c of chunks)c.part.visible=c.start<d+(low?680:1050)&&c.start+425>d;
 };
}
