import * as T from "three";
import { caustics } from "../ionwake/surfaces.js";

// Direction, amplitude, period and phase are shared by the CPU boat suspension
// and the vertex shader. World coordinates keep the moving patch seamless.
const waves = [
  [ 0.156,  0.203, .62, 1.16, 0],
  [-0.272,  0.168, .36, 1.55, 2.2],
  [ 0.132,  0.569, .195, 2.12, .7],
  [ 0.703, -0.473, .106, 2.61, .3],
  [-1.126,  0.776, .068, 3.6, 1.3],
  [ 0.421,  1.731, .048, 4.15, 2.5],
];
export function swell(x,z,t) {
  let y = 0;
  for (const [kx,kz,h,w,phase] of waves)
    y += h * Math.sin(kx*x + kz*z - w*t + phase);
  return y;
}
const swellGL = waves.map(([kx,kz,h,w,ph]) =>
  'wave(p,vec2(' + kx + ',' + kz + '),' + h + ',' + w + ',' + ph.toFixed(2) + ',displace,slope);'
).join('\n');

// Two uncorrelated noise channels + two scales of looping billow noise.
// Mipmapped so distant breakers do not crawl on a phone.
function weatherTexture(seed) {
  const n = 256;
  const bytes = new Uint8Array(n*n*4);
  const rand = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0)>>>8)/16777216;
  const grid = Float32Array.from({length:n*n},rand);
  function noise(x,y,k) {
    const a = Math.floor(x), b = Math.floor(y);
    const fetch = (i,j) => grid[(j%k)*n+i%k];
    let u = x-a, v = y-b;
    u *= u*(3-2*u);
    v *= v*(3-2*v);
    return (1-v)*((1-u)*fetch(a,b)+u*fetch(a+1,b)) + v*((1-u)*fetch(a,b+1)+u*fetch(a+1,b+1));
  }
  for (let y=0; y<n; ++y) for(let x=0; x<n; ++x) {
    const i = (y*n+x)*4;
    bytes[i] = 255*rand();
    bytes[i+1] = 255*rand();
    let billow=0, ridge=0, sum=0;
    for(let k=4,amp=1;k<=256;k*=2,amp*=.59) {
      const u=noise(x*k/n,y*k/n,k);
      billow += u*amp;
      ridge += Math.abs(u*2-1)*amp;
      sum+=amp;
    }
    bytes[i+2]=255*billow/sum;
    bytes[i+3]=255*ridge/sum;
  }
  const tex=new T.DataTexture(bytes,n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.needsUpdate=true;
  return tex;
}
const moon = new T.Vector3(.39,.182,-1).normalize();
// The original storm palette was authored for display. Decode before ACES.
const output = `
  gl_FragColor.rgb=pow(max(gl_FragColor.rgb,vec3(0.)),vec3(2.2));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const common = `
uniform float uTime;
uniform vec3 uMoon;
uniform sampler2D uNoise;
uniform vec3 uLighthouse;
uniform vec3 uBoat;
uniform vec2 uAxis;
uniform float uSpeed;
uniform vec4 uGate;
const vec3 horizon = vec3(.277,.371,.477);
const vec3 amber = vec3(1.,.538,.188);
float sat(float n){return clamp(n,0.,1.);}
float sq(float x){return x*x;}
`;

export function createOcean(scene,high,seed) {
  const uniforms={
    uTime:{value:0}, uNoise:{value:weatherTexture(seed)},uMoon:{value:moon},
    uLighthouse:{value:new T.Vector3()}, uBoat:{value:new T.Vector3()},
    uAxis:{value:new T.Vector2(0,1)}, uSpeed:{value:1}, uGate:{value:new T.Vector4()},
  };
  const sky = new T.Mesh(new T.SphereGeometry(1050,36,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms,
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);
      }`,
    fragmentShader:common+`
      varying vec3 dir;
      void main() {
        vec3 v=normalize(dir);
        float high=max(0.,v.y);
        float moonDist=length(v-uMoon);
        float moonshine=exp(-4.5*moonDist);
        vec2 uv=v.xz/(high+.087)*.055+uTime*vec2(.001,-.0004);
        vec2 warp=texture2D(uNoise,uv*.67).ba;
        vec2 cloud=texture2D(uNoise,uv+warp*.134).ba;
        vec2 detail=texture2D(uNoise,uv*3.4-vec2(uTime*.002,0.)).ba;
        float deck=cloud.x*.72+detail.x*.24+warp.x*.22-.10*detail.y;
        float shade=smoothstep(.29,.70,deck+high*.15-moonshine*.16);
        float shape=smoothstep(.06,.24,high);
        vec3 pale=mix(horizon,vec3(.132,.218,.337),smoothstep(.0,.45,high));
        vec3 dark=mix(vec3(.228,.304,.395),vec3(.042,.072,.141),smoothstep(.0,.28,high));
        vec3 sky=mix(pale,dark,shade)+vec3(.07,.089,.109)*detail.y*shape;
        sky+=vec3(.65,.78,.9)*moonshine*(.53-.31*shade);
        sky+=vec3(.4,.36,.27)*exp(-16.*moonDist)*(1.-.68*shade);
        float disc=1.-smoothstep(.025,.0265,moonDist);
        sky=mix(sky,vec3(1.23,1.09,.91)-.18*detail.y,disc*(1.-.53*shade));
        float seam=exp(-300.*sq(high-.036))*(.5+.5*v.x);
        sky+=vec3(.195,.094,.033)*seam*(1.-.7*shade);
        gl_FragColor=vec4(mix(horizon,sky*vec3(.82,.88,.97),smoothstep(-.01,.055,v.y)),1.);
        ${output}
      }`
  }));
  sky.name="Drifting storm ceiling";
  sky.renderOrder=-10;
  scene.add(sky);

  const res=high?318:172;
  const field=new T.PlaneGeometry(2,2,res,res);
  field.rotateX(-Math.PI/2);
  const vertices=field.attributes.position;
  // Concentrate points within 18 metres of the launch, stretch to the horizon.
  const stretch=v=>v*(32+52*v*v+425*Math.pow(v,6));
  for(let i=0;i<vertices.count;i++)vertices.setXYZ(i,stretch(vertices.getX(i)),0,stretch(vertices.getZ(i)));
  const ocean=new T.Mesh(field,new T.ShaderMaterial({
    side:T.DoubleSide,uniforms,
    vertexShader:common+`
      varying vec3 world;
      varying vec3 normalW;
      varying float crest;
      void wave(vec2 p,vec2 k,float h,float omega,float phase,inout vec3 offset,inout vec2 grad) {
        float f=dot(p,k)-omega*uTime+phase;
        float s=sin(f), c=cos(f);
        offset.y+=h*s;
        offset.xz+=.53*h*normalize(k)*c;
        grad+=h*k*c;
      }
      void main() {
        vec2 p=position.xz+uBoat.xz;
        vec2 slope=vec2(0.);
        vec3 displace=vec3(0.);
        ` + swellGL + `
        float farD=1.-smoothstep(70.,300.,length(position.xz));
        world=vec3(p.x,0.,p.y)+displace*farD;
        normalW=normalize(vec3(-slope.x,1.,-slope.y));
        crest=(world.y+.7*length(slope))*farD;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:common+caustics+`
      varying vec3 world;
      varying vec3 normalW;
      varying float crest;
      float reflectedLamp(vec3 lamp, vec3 V, vec3 N, float width) {
        vec3 L=lamp-world;
        float fade=1./(1.+.009*dot(L,L));
        vec3 h=normalize(normalize(L)+V);
        float a=max(0.,dot(N,h));
        return fade*(.23+pow(a,width)+pow(a,width*8.)*3.);
      }
      void main(){
        vec2 p=world.xz;
        vec3 V=normalize(cameraPosition-world);
        float depth=length(cameraPosition-world);
        float detail=1.-smoothstep(30.,150.,depth);
        vec2 curl=texture2D(uNoise,p*.024+vec2(.006,-.014)*uTime).ba;
        vec4 m=texture2D(uNoise,p*vec2(.101,.146)+vec2(.011,-.03)*uTime+curl*.092);
        vec4 s=texture2D(uNoise,p*.394-vec2(-.038,.091)*uTime+curl*.12);
        vec2 micro=(m.ba-.4)*.47+(s.ba-.4)*.22+(s.rg-.5)*.052;
        vec3 N=normalize(normalW+vec3(micro.x,0.,micro.y)*detail);
        vec3 R=reflect(-V,N);
        float fres=pow(1.-sat(dot(V,N)),3.6);
        float spec=sat(dot(R,uMoon));
        float glitter=(pow(spec,95.)*.31+pow(spec,720.)*1.26);
        float lit=1.-smoothstep(.04,.74,R.y);
        vec3 reflection=mix(vec3(.111,.173,.265),horizon,lit);
        vec2 skyUV=R.xz*(.055/(max(R.y,0.)+.087))+uTime*vec2(.001,-.0004);
        reflection*=.77+.45*texture2D(uNoise,skyUV).b;
        reflection+=vec3(.21,.245,.276)*pow(spec,6.);
        float swell=sat((world.y+1.)*.45+.25*N.z);
        vec3 colour=mix(vec3(.016,.056,.105),vec3(.037,.197,.239),swell);
        // Thin, backlit wave crests transmit moonlight.
        colour+=vec3(.025,.15,.16)*smoothstep(.45,1.4,crest)*pow(sat(dot(-V,uMoon)),3.);
        colour=mix(colour,reflection,.125+.69*fres)*vec3(.84,.82,.86)+glitter*vec3(.86,.93,1.);
        float noise=.54*m.a+.26*s.a+.2*curl.y;
        float breaker=smoothstep(.91,1.56,crest+noise*.81-.15);
        float foam=smoothstep(.53,1.,breaker*.8+noise*.85)*.89;
        vec2 b=p-uBoat.xz;
        float aft=dot(b,uAxis);
        float beam=abs(dot(b,vec2(uAxis.y,-uAxis.x)));
        float edge=1.45+.31*aft+.24*sin(aft*1.9+uTime*3.4)+curl.y;
        float wake=max(0.,aft+3.35);
        float flare=1.-smoothstep(.2,.96+wake*.12,abs(beam-edge));
        float front=smoothstep(-3.8,-.1,aft);
        float trail=exp(-beam*beam/(2.+wake*.72))*smoothstep(3.3,6.,aft);
        float churn=(flare*front+trail)*exp(-.043*wake)*(.35+.65*uSpeed);
        churn*=.52+.63*noise+.41*curl.y;
        foam=max(foam,smoothstep(.025,.96,churn+noise*.33-.095));
        colour*=1.-.68*exp(-sq(beam/2.2)-sq(aft/5.4));
        colour+=amber*reflectedLamp(uBoat+vec3(0.,2.65,1.7),V,N,50.)*.84*exp(-length(b)*.102);
        colour+=amber*reflectedLamp(uLighthouse,V,N,65.)*2.;
        float island=length(p-uLighthouse.xz);
        vec2 bed=p+N.xz*1.35-V.xz*2.;
        float shelf=1.-smoothstep(9.,32.,island+6.*curl.x);
        float reef=max(shelf,.57*smoothstep(.59,.8,texture2D(uNoise,p*.008).b));
        colour+=vec3(.035,.21,.17)*reef*detail*(1.-fres)*(.3+causticLight(bed*.79,uTime*.77));
        foam=max(foam,(1.-smoothstep(5.,12.,island+noise*3.))*(noise+.2));
        vec2 buoy=p-uGate.xy;
        buoy.x=abs(buoy.x)-uGate.z;
        colour+=vec3(1.,.465,.105)*exp(-.40*length(buoy))*(.33+.56*curl.x)*uGate.w;
        vec3 froth=mix(vec3(.32,.448,.555),vec3(.946,.986,1.),sat(.21+noise+.16*N.z+.21*foam));
        colour=mix(colour,froth,sat(foam*(.68+.58*noise)));
        float mist=exp(-.015*abs(world.y))*(.0045+.002*curl.x);
        colour=mix(colour,horizon,1.-exp(-depth*mist));
        gl_FragColor=vec4(colour,1.);
        ${output}
      }`
  }));
  ocean.name="North Channel";
  ocean.frustumCulled=false;
  scene.add(ocean);
  return (t,camera,boat,lamp,next,radius,speed)=>{
    sky.position.copy(camera.position);
    uniforms.uTime.value=t;
    uniforms.uBoat.value.copy(boat.position);
    uniforms.uLighthouse.value.copy(lamp);
    uniforms.uAxis.value.set(Math.sin(boat.rotation.y),Math.cos(boat.rotation.y));
    uniforms.uGate.value.set(next?.x||0,-(next?.distance||0),radius,next?1:0);
    uniforms.uSpeed.value=Math.min(1.25,speed/14);
  };
}
