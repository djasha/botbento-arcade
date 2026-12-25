import * as T from "three";
import { caustics } from "./surfaces.js";
import { Reflector } from "three/addons/objects/Reflector.js";

export function rng(seed){
  let state=seed>>>0;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
export const channel = d => 84*Math.sin(.0041*d-.75)+30*Math.cos(.0075*d+.3)+13*Math.sin(.0091*d+1);
export const slope = d => (channel(d+.5)-channel(d-.5));

const noise=`
uniform sampler2D field;
float n(vec2 p) {return texture2D(field,p/256.,-1.1).r;}
float fb(vec2 p){
  return n(p)*.52+n(p*2.05+21.)*.26+n(p*4.14+61.)*.14+n(p*8.37)*.08;
}
`;

function pattern(){
  const rand=rng(107);
  const pixels=new Uint8Array(256*256*4);
  for(let i=0;i<pixels.length;i++)pixels[i]=Math.floor(rand()*256);
  const m=new T.DataTexture(pixels,256,256);
  m.wrapS=m.wrapT=T.RepeatWrapping;
  m.magFilter=T.LinearFilter;m.minFilter=T.LinearMipmapLinearFilter;m.generateMipmaps=true;
  m.needsUpdate=true;return m;
}

// A distant gas giant. The two halves of each inclined ring occlude correctly
// against the hemisphere. The sky follows both the pilot and its water reflection.
const skyFS=noise+`
varying vec3 ray;
uniform float clock;
uniform vec3 sun;
void main(){
 vec3 r=normalize(ray);
 float h=max(0.,r.y);
 float glare=max(dot(sun,r),0.);
 vec3 sky=mix(vec3(1.46,.88,.40),vec3(.059,.345,.81),smoothstep(-.016,.29,pow(h,.72)));
 sky=mix(sky,vec3(.007,.036,.16),smoothstep(.06,.72,h));
 sky+=vec3(1.,.67,.31)*(.45*pow(glare,7.)+.8*pow(glare,70.)+1.45*pow(glare,540.));
 sky+=vec3(5.,3.8,2.8)*smoothstep(.99967,.99984,glare);
 vec3 center=normalize(vec3(.212,.212,-1.));
 vec3 u=normalize(cross(center,vec3(0,1,0)));
 vec3 v=cross(u,center);
 vec2 p=vec2(dot(r,u),dot(r,v))/.172;
 float radial=length(p);
 float air=smoothstep(.01,.19,h);
 if(dot(r,center)>.73){
   vec2 q=mat2(.929,-.37,.37,.929)*p;
   float arc=length(q*vec2(1.,5.4));
   float gap=smoothstep(1.31,1.34,arc)*(1.-smoothstep(2.05,2.085,arc));
   gap*=.27+.37*smoothstep(1.48,1.51,arc)+.12*sin(arc*190.)+.09*sin(arc*70.);
   gap*=1.-.8*smoothstep(1.71,1.715,arc)*(1.-smoothstep(1.76,1.77,arc));
   float disk=1.-smoothstep(.992,1.003,radial);
   float facing=sqrt(max(0.,1.-radial*radial));
   vec3 normal=normalize(vec3(p,facing));
   float diffuse=clamp(dot(normal,vec3(-.69,.62,.32))+.23,0.,1.);
   float cloud=fb(vec2(q.x*6.,q.y*31.+3.*facing))-.5;
   float lines=.5+.5*sin(19.*q.y+4.*facing+2.*cloud);
   vec3 gas=mix(vec3(.45,.118,.11),vec3(1.21,.76,.42),.4+.31*lines+cloud*.83);
   vec3 planet=mix(vec3(.025,.079,.20),gas,diffuse);
   planet+=vec3(.62,.85,1.)*pow(1.-facing,3.)*.62;
   sky=mix(sky,planet,disk*air*.96);
   sky+=vec3(.84,.87,.98)*exp(-abs(radial-1.)*40.)*air*.21;
   float visible=mix(1.,1.-disk,smoothstep(-.04,.04,q.y));
   sky=mix(sky,vec3(1.15,.87,.61),air*visible*gap);
 }
 // High cirrus and the broken bright caps of much lower clouds.
 vec2 uv=(r.xz/(h+.072))*vec2(2.3,4.6)+vec2(clock*.016,28.);
 float f=fb(uv)+.34*fb(uv*2.5);
 float deck=smoothstep(.72,.84,f)*smoothstep(.005,.098,h)*(1.-smoothstep(.22,.55,h));
 sky=mix(sky,mix(vec3(.64,.62,.69),vec3(1.35,1.24,.96),smoothstep(.73,1.,f)),deck*.76);
 sky=mix(sky,vec3(1.19,1.02,.79),1.-smoothstep(.0,.074,h));
 gl_FragColor=vec4(sky,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

const lake=noise+caustics+`
uniform sampler2D tDiffuse;
uniform float clock;
uniform float mirrored;
uniform vec3 sun;
uniform vec4 racers[4];

varying vec3 pos;
varying vec4 mirrorUV;
void main() {
 vec3 view = normalize(cameraPosition-pos);
 float d=distance(cameraPosition,pos);
 vec2 uv=pos.xz;
 vec2 flow=vec2(.52,.26)*clock;
 float rip=n(uv*vec2(.55,2.9)+flow)+.48*n(uv*vec2(1.95,7.8)-flow*1.85);
 float ridges=fb(uv*.081+flow*.024);
 vec2 wind=texture2D(field,uv*vec2(.037,.082)-flow*.014).gb-.5;
 vec2 slope=vec2(rip-.76,ridges-.48)*.058+wind*.035;
 vec3 norm=normalize(vec3(slope.x,1.,slope.y));
 float fres=pow(1.-max(0.,dot(view,norm)),3.7);
 float light=pow(max(dot(reflect(-view,norm),sun),.0),400.);
 vec3 base=mix(vec3(.002,.033,.077),vec3(.003,.36,.41),smoothstep(.23,.82,ridges));
 // Refract down to the salt crust. Deep channels lose the pattern.
 float shoal=smoothstep(.39,.69,ridges)*(1.-smoothstep(22.,95.,d));
 vec2 bed=uv-view.xz*1.2+slope*2.6;
 base+=vec3(.25,.64,.49)*shoal*causticLight(bed*.96,clock*.64);
 base+=vec3(.047,.094,.123)*smoothstep(.91,1.42,rip);
 vec2 tc=mirrorUV.xy/max(.01,mirrorUV.w);
 vec3 reflection=texture2D(tDiffuse,clamp(tc+slope*vec2(.26,.52),.001,.999)).rgb;
 vec3 fallback=mix(vec3(.115,.39,.46),vec3(1.08,.83,.58),fres);
 reflection=mix(fallback,reflection,mirrored);
 float roughness=smoothstep(.55,1.15,rip);
 reflection=mix(reflection,fallback,.22*roughness);
 vec3 col=mix(base,reflection*vec3(.71,.91,.99),.095+.66*fres);
 col+=vec3(1.,.87,.59)*(light*2.8+smoothstep(.966,1.,wind.x+wind.y)*.75);
 float backlight=pow(max(0.,dot(-view,sun)),4.);
 vec3 spray=vec3(.61,1.01,1.16)+vec3(.72,.46,.18)*backlight;
 for(int i=0;i<4;i++) {
    vec4 boat=racers[i];
    if(boat.w<0.)continue;
    vec2 q=uv-boat.xy; q.x+=boat.z*q.y;
    vec2 shadow=(q+vec2(-1.2,1.05))/vec2(2.1,3.35);
    col*=1.-.74*exp(-.55*dot(shadow,shadow));
    float a=q.y-1.8;
    float wake=abs(abs(q.x)-1.65-a*.21);
    float foam=1.-smoothstep(.1,max(.25,.42+.065*a),wake+wind.x*.44);
    float trail=step(0.,a)*exp(-max(a,0.)*.065);
    // Forward-scattered sunlight through the thin lips of the wake.
    col+=spray*trail*(foam*(.58+rip*.65)+.26*exp(-q.x*q.x*.23));
    float t=max(0.,q.y-2.75);
    col+=vec3(.012,.69,.94)*exp(-.96*t-.8*abs(q.y-t-2.75)-1.57*abs(abs(q.x)-1.83))*(1.+boat.w);
 }
 float veil=1.-exp(-.0017*max(0.,d-35.));
 vec3 haze=mix(vec3(.69,.79,.87),vec3(1.42,.91,.55),pow(max(0.,dot(-view,sun)),5.));
 col=mix(col,haze,veil);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const lakeVS=`
uniform mat4 textureMatrix;
varying vec3 pos;
varying vec4 mirrorUV;
void main(){
 vec4 p=modelMatrix*vec4(position,1.);
 pos=p.xyz;
 mirrorUV=textureMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*viewMatrix*p;
}`;

export function createSky(scene, quality){
 const high=quality==="high",field=pattern(),clock={value:0},sun=new T.Vector3(-.61,.425,-.62).normalize();
 const uniforms={sun:{value:sun},field:{value:field},clock};
 const dome=new T.Mesh(new T.SphereGeometry(1460,40,20),new T.ShaderMaterial({
  depthWrite:false,side:T.BackSide,uniforms,
  vertexShader:`varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,
  fragmentShader:skyFS,
 }));
 dome.frustumCulled=false;dome.renderOrder=8;scene.add(dome);
 const racers=Array.from({length:4},()=>new T.Vector4());
 const shader={uniforms:{textureMatrix:{value:new T.Matrix4()},tDiffuse:{value:null},color:{value:new T.Color()},
  mirrored:{value:high?1:0},racers:{value:racers},...uniforms},vertexShader:lakeVS,fragmentShader:lake};
 const geo=new T.PlaneGeometry(3400,3400);
 const lakeMesh=high?new Reflector(geo,{shader,textureWidth:640,textureHeight:384,multisample:0,clipBias:.001}):
    new T.Mesh(geo,new T.ShaderMaterial(shader));
 const u=lakeMesh.material.uniforms;
 u.field=uniforms.field;u.clock=clock;u.racers.value=racers;
 lakeMesh.rotation.x=-Math.PI*.5;lakeMesh.renderOrder=4;scene.add(lakeMesh);
 return {field,sun,update(s,time){
   clock.value=time;
   lakeMesh.position.z=-s.d;
   for(let i=0;i<4;i++){
     const c=i?s.rivals[i-1]:s;
     racers[i].set(channel(c.d)+c.x,-c.d,slope(c.d),c.end?-1:!i&&s.boosting?1:0);
   }
 }};
}
