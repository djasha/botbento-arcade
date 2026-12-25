import * as T from "three";
import { beginWorld, followSun, rimLight, surfaceMap } from "./surfaces.js";
import { createAsset } from "./model.js";
import { createSky, channel, slope, rng } from "./sky.js";
import { canyon } from "./canyon.js";
import { createCourse } from "./course-art.js";
import { createIonRace, clamp } from "./race.js";
export { createAsset };

// Latitude-longitude light probe for the canopy, ceramic panels and engine rims.
function saltProbe(){
 const w=128,h=64,map=new Uint8Array(w*h*4),c=new T.Color();
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const u=i/w,v=j/h;
   if(v<.5)c.set(0x148a90).lerp(new T.Color(0xacf0eb),v*1.3);
   else c.set(0xffdbb2).lerp(new T.Color(0x388ddd),Math.min(1,(v-.5)*3.25));
   const ridge=.03+.035*Math.sin(43*u)+.026*Math.sin(97*u+.44);
   if(Math.abs(v-.5)<ridge)c.set(0x9a4d33);
   c.convertLinearToSRGB();
   const k=4*(j*w+i);
   map[k]=c.r*255;map[k+1]=c.g*255;map[k+2]=c.b*255;map[k+3]=255;
 }
 const texture=new T.DataTexture(map,w,h);
 texture.mapping=T.EquirectangularReflectionMapping;texture.colorSpace=T.SRGBColorSpace;texture.needsUpdate=true;
 return texture;
}
function flareTexture(){
 const n=64,bytes=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const a=clamp(1-Math.hypot(x-31.5,y-31.5)/32,0,1);
    bytes.set([255,255,255,255*a*a],(y*n+x)*4);
 }
 const map=new T.DataTexture(bytes,n,n);map.magFilter=T.LinearFilter;map.needsUpdate=true;return map;
}
function exhaust(craft,flame){
 const plumes=[];
 for(const [x,y,z] of craft.userData.exhaust){
   const lamp=new T.Sprite(new T.SpriteMaterial({map:flame,transparent:true,depthWrite:false,blending:T.AdditiveBlending,color:0x60deff,toneMapped:false}));
   lamp.position.set(x,y,z+.12);lamp.renderOrder=14;craft.add(lamp);
   const jet=new T.Mesh(new T.CylinderGeometry(.026,.30,1,12,1,true).rotateX(Math.PI*.5).translate(0,0,.5),new T.ShaderMaterial({
     uniforms:{boost:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
     vertexShader:`varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`uniform float boost;varying vec2 at;
       void main(){float a=1.-at.y;vec3 color=mix(vec3(.01,.42,.94),vec3(.58,1.,1.),a*a);
       gl_FragColor=vec4(color*(1.6+boost*2.8),a*a*(.43+.38*boost));
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`,
   }));
   jet.material.forceSinglePass=true;jet.position.set(x,y,z);jet.renderOrder=12;craft.add(jet);
   plumes.push({lamp,jet,k:x===0?.5:1});
 }
 return (speed,hot,time)=>{
   for(const {lamp,jet,k} of plumes){
      const pulse=.91+.09*Math.sin(48*time+11*k);
      const power=(hot?1.3:.78)*pulse;
      lamp.scale.setScalar(k*2.62*power);lamp.material.opacity=hot?.94:.72;
      jet.material.uniforms.boost.value=hot?1:0;
      jet.scale.set(k,k,k*power*(1.25+speed*(hot?.024:.009)));
   }
 };
}
function sparks(scene,low){
 const count=low?74:210,r=rng(3967),xyz=new Float32Array(count*3),choice=new Float32Array(count*4);
 for(let i=0;i<choice.length;i++)choice[i]=r();
 const geometry=new T.BufferGeometry(),attr=new T.BufferAttribute(xyz,3);
 geometry.setAttribute("position",attr);
 const mist=new T.Points(geometry,new T.PointsMaterial({size:.085,color:0xacfffa,transparent:true,depthWrite:false,opacity:.75,blending:T.AdditiveBlending}));
 mist.frustumCulled=false;mist.renderOrder=10;scene.add(mist);
 return (s,t,run)=>{
    mist.visible=run;
    if(!run)return;
    for(let i=0;i<count;i++){
       const k=i*4,a=(choice[k]+t*(2.1+choice[k+1]))%1;
       const side=i%2?1:-1,tail=a*9+1.27;
       xyz[3*i]=channel(s.d-tail)+s.x+side*(1.44+choice[k+2]+tail*.29)-s.vx*a*.055;
       xyz[3*i+1]=.03+Math.sin(a*2.76)*choice[k+3]*1.42;
       xyz[3*i+2]=-s.d+tail;
    }
    attr.needsUpdate=true;
 };
}

export function createGame({scene,camera,renderer,options,quality,reducedMotion,finish,sound}){
 const sim=createIonRace({difficulty:options.difficulty,finish,sound}), s=sim.state;
 const low=quality==="low", probe=saltProbe();
 const finishWorld=beginWorld(scene,renderer,.82);
 scene.environment=probe;scene.environmentIntensity=.55;
 scene.fog=new T.FogExp2(0xffe2c7,.0025);
 const sky=createSky(scene,quality);
 const light=new T.DirectionalLight(0xffe4b6,3.00);
 light.position.copy(sky.sun).multiplyScalar(70);
 const trackSun=followSun(scene,light,!low);
 const fill=new T.DirectionalLight(0xbde3ff,1.1);fill.position.set(4,6,7);
 scene.add(light,fill,new T.HemisphereLight(0xe1e9ff,0x72b2aa,1.33));
 const updateRocks=canyon(scene,sky,quality),updateProps=createCourse(scene,sim.level,quality);
 const mist=sparks(scene,low),flame=flareTexture();
 const ceramic=surfaceMap(442);
 const pilots=[options.accent, "#ffe135", "#197cff", "#373247"].map((paint,i)=>{
   const craft=createAsset(paint);
   const {ivory,accent,canopy,glow}=craft.userData.materials;
   rimLight(ivory,0x85faff,.39,ceramic);
   rimLight(accent,0x70efff,.49,ceramic);
   rimLight(canopy,0x98f8ff,.62);
   glow.toneMapped=true;
   glow.emissiveIntensity=3.4;
   if(i) {
     craft.scale.setScalar(.91);
     craft.userData.materials.ivory.color.set([0,0x433949,0x9fbde3,0xff744d][i]);
     craft.userData.materials.glow.emissive.set(i===2?0x46f7f3:0xff8134);
   }
   scene.add(craft);
   return {craft,fire:exhaust(craft,flame)};
 });
 let clock=0,camDrift=0,camRoll=0,camBoost=0,orbit=0;
 function reset(){sim.reset();clock=camDrift=camRoll=camBoost=orbit=0}
 function render(dt,mode){
   const ready=mode==="ready",run=mode==="play",time=clock+=dt;
   const effect=reducedMotion?0:1;
   const yaw=-Math.atan(slope(s.d));
   if(ready)orbit+=dt;else if(run)orbit=0;
   const pan=ready?Math.cos(orbit*.34)*1.5*effect:0;
   const imp=1-Math.exp(-6.7*dt);
   camDrift+=(clamp(s.vx/27,-1,1)-camDrift)*imp;
   camBoost+=((s.boosting?1:0)-camBoost)*imp;
   camRoll+=((camDrift*.068+(slope(s.d+40)-slope(s.d))*.27)-camRoll)*imp;
   const hover=1.34+.044*Math.sin(3.4*time);
   const px=channel(s.d)+s.x;
   for(let i=0;i<4;i++){
     const {craft,fire}=pilots[i],r=i?s.rivals[i-1]:s;
     craft.visible=!i||(!r.end&&r.d>s.d-9&&r.d<s.d+(low?190:365));
     if(!craft.visible)continue;
     const dx=i?.045*Math.sin(time*1.45+i):camDrift;
     craft.position.set(i?channel(r.d)+r.x:px,hover+.085*Math.sin(4*time+i*13),-r.d);
     const lift=.017-.05*(i?0:camBoost)+.01*Math.sin(time*3+i);
     craft.rotation.set(lift,-Math.atan(slope(r.d))-dx*.135,-dx*.41-(slope(r.d+36)-slope(r.d))*.32,"YXZ");
     fire(r.speed,i?r.speed>110:s.boosting,time);
   }
   const narrow=clamp((1.2-camera.aspect)*1.27,0,1);
   camera.fov=54+17*narrow+(run?3:0)+camBoost*effect*9;
   const arm=11.35+narrow*2.65+camBoost*effect*.94;
   const aim=30+9*camBoost;
   const jiggle=effect*clamp((s.bump-.32)*2.86,0,1)*.093;
   camera.position.set(px+Math.sin(yaw)*arm+pan-camDrift*.94,4.08+narrow*.25+jiggle*Math.sin(time*74),-s.d+Math.cos(yaw)*arm);
   camera.lookAt(channel(s.d+aim)+s.x*.78+camDrift*3.1,1.54+narrow,-s.d-aim);
   camera.rotateZ(effect*camRoll+jiggle*.25*Math.sin(time*65));
   camera.near=.14;camera.far=1670;camera.updateProjectionMatrix();
   trackSun(pilots[0].craft.position);
   sky.update(s,time);updateRocks(s.d);updateProps(s.d);mist(s,time,!ready);
 }
 return {reset,update:sim.update,inspect:sim.inspect,status:sim.status,render,dispose:finishWorld()};
}
