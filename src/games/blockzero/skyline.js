// One draw for all four rings, including mechanical floors and navigation
// lights. Each setback shares its tower's coordinates and facade variant.
import * as THREE from "three";

// The same scattering lobe as the arena sky (world.js), so a tower fades into
// the horizon behind it. The air thins with height: integrate it between the
// eye and the facade, which leaves crowns crisp above their drowned streets.
const haze = /* glsl */`
  vec3 mieHaze(vec3 air,float mu){
    float d=1.25-clamp(mu,-1.,1.);
    float forward=.125*inversesqrt(d*d*d);
    vec3 slate=air*vec3(.53,.71,1.04);
    return mix(slate,air,.57+.38*mu)+vec3(1.,.54,.16)*length(air)*(.74*forward+.22*smoothstep(.23,.87,mu));
  }
  float skylineHaze(float metres,float eye,float y){
    float rise=(y-eye)*.027;
    float column=abs(rise)<.01 ? 1. : (1.-exp(-rise))/rise;
    return 1.-exp(-max(0.,metres-36.)*.0062*exp(-.027*(eye-5.))*column);
  }
`;

export function addSkyline(group, [colour, normal, surface], sunDir, clock = {value:0}) {
  let seed=781;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const matrices=[], attributes=[];
  for (const [ring,count,radius] of [[0,17,45],[1,31,81],[2,53,137],[3,61,195]]) {
    for (let i=0;i<count;i++) {
      const angle=2*Math.PI*(i+ring*.31+rand()*.19)/count;
      const r=radius+rand()*8, x=Math.cos(angle)*r, z=Math.sin(angle)*r;
      const yaw=Math.round(angle*4/Math.PI)*Math.PI/4 + (i%3===1 ? .18 : 0);
      const c=Math.cos(yaw),s=Math.sin(yaw), variant=Math.floor(rand()*5);
      const width=8+rand()*5+ring*2, depth=width*(.65+rand()*.34);
      const top=-9+rand()*(ring*9+21)+(i%6===1?9+ring*4:0);
      const tint=rand(), offset=rand(), pitch=10+rand()*7;
      function box(dx,dz,y,w,d,h,kind=variant) {
        const scale=new THREE.Vector3(w,h,d);
        matrices.push(new THREE.Matrix4().makeRotationY(yaw).scale(scale)
          .setPosition(x+dx*c+dz*s,y+h*.5,z-dx*s+dz*c));
        attributes.push(kind,tint,offset,pitch);
      }
      let w=width, d=depth;
      box(0,0,-52,w,d,top+52);
      let roof=top;
      const setbacks=Math.floor(rand()*4);
      for (let j=0;j<setbacks;j++) {
        const h=2+rand()*4;
        box(0,0,roof,w+.22,d+.22,.37,5);
        w*=.78; d*=.83;
        box(0,0,roof,w,d,h);
        roof+=h;
      }
      box(0,0,roof,w+.32,d+.32,.29,5);
      box(0,0,roof+.29,w*.56,d*.46,1.37,6);
      if (ring<3 && top>7) {
        // Shadow reveal under a projecting cornice, with a recessed plant floor.
        box(0,0,top-.93,width+.24,depth+.24,.72,6);
        box(0,0,top-1.08,width+.48,depth+.48,.15,5);
      }
      if (ring<2) {
        for (const side of [-1,1]) {
          box(side*w*.32,0,roof+.28,w*.15,d*.63,.83,5);
          for(let j=0;j<3;j++) box(side*w*.32,(j-1)*d*.2,roof+1.1,.73,.73,.09,6);
        }
        if (i%3===1) for (const k of [-1,1]) {
          for (const j of [-1,1]) box(k*width*.49,j*depth*.49,-44,.38,.43,top+44,5);
        }
      }
      if (i%3===0 || i%7===1) {
        const h=3+rand()*7;
        box(0,0,roof+1.6,.22,.22,h,5.25);
        box(0,0,roof+h+1.6,.31,.31,.44,7);
      }
    }
  }
  const g=new THREE.BoxGeometry();
  g.setAttribute("tower",new THREE.InstancedBufferAttribute(new Float32Array(attributes),4));
  const m=new THREE.ShaderMaterial({
    name:"Skyline",
    uniforms:{colour:{value:colour},relief:{value:normal},surface:{value:surface},sun:{value:sunDir},clock},
    vertexShader:`
      attribute vec4 tower;
      flat varying vec4 info; varying vec3 p, n, tangent, core; varying vec2 metres; varying float climb;
      void main(){
        mat4 model=modelMatrix*instanceMatrix;
        vec3 right=normalize(model[0].xyz),forward=normalize(model[2].xyz);
        n=normalize(mat3(model)*normal);
        tangent=abs(normal.x)>.5?-normal.x*forward:normal.z*right;
        info=tower;
        p=(model*vec4(position,1.)).xyz;
        // Keep a beacon a few pixels wide on the far rings, or it flickers.
        core=p-model[3].xyz;
        if(tower.x>6.5) core*=max(1.,distance(model[3].xyz,cameraPosition)*.0125);
        p=model[3].xyz+core;
        climb=position.y+.5;
        metres=vec2(dot(tangent,p-model[3].xyz),p.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:haze+`
      uniform sampler2D colour,relief,surface;
      uniform vec3 sun; uniform float clock;
      flat varying vec4 info; varying vec3 p,n,tangent,core; varying vec2 metres; varying float climb;
      float hash(vec2 q){ return fract(sin(dot(q,vec2(12.9898,78.233))+info.z*41.7)*43758.55); }
      void main(){
        vec3 ray=p-cameraPosition, v=normalize(ray);
        float distanceToEye=length(ray);
        float mu=dot(v,sun);
        // Obstruction lights: most are red, a few towers carry amber or cyan.
        vec3 beacon=info.z<.62 ? vec3(1.,.045,.018) : info.z<.83 ? vec3(1.,.38,.035) : vec3(.05,.72,1.);
        float pulse=smoothstep(.76,.99,sin(clock*3.3+info.z*6.28));
        float lamp=0.;
        vec3 col=mix(vec3(.039,.06,.087),vec3(.19,.17,.14),info.y)*(.59+max(0.,dot(n,sun)));
        if (info.x<4.5 && abs(n.y)<.5) {
          vec2 tile=metres/info.w+vec2(info.z,info.y);
          // Differentiate before wrapping, keeping the footprint inside the
          // selected plate at distance and at glancing angles.
          vec2 dx=dFdx(tile)*vec2(.2,1.),dy=dFdy(tile)*vec2(.2,1.);
          vec2 uv=vec2((info.x+.012+.976*fract(tile.x))*.2,fract(tile.y));
          vec3 albedo=textureGrad(colour,uv,dx,dy).rgb;
          vec3 mask=textureGrad(surface,uv,dx,dy).rgb;
          vec2 slope=textureGrad(relief,uv,dx,dy).rg*2.-1.;
          vec3 N=normalize(n+.44*(slope.x*tangent+vec3(0.,slope.y,0.)));
          vec3 ref=reflect(v,N);
          float rough=clamp(mask.r*.85+.17*info.z,.07,1.);
          float sunFace=max(dot(N,sun),0.);
          vec3 glass=mix(vec3(.018,.052,.098),vec3(.38,.48,.66),smoothstep(-.25,.45,ref.y));
          glass+=vec3(1.75,.73,.3)*pow(max(dot(sun,ref),0.),mix(96.,9.,rough));
          vec3 tint=mix(vec3(.5,.81,1.16),vec3(1.04,.76,.57),info.y);
          col=albedo*tint*(.64+sunFace*1.45);
          col=mix(col,glass*tint,(.17+mask.g*.38)*(1.-rough*.7));
          // One room per window of the plate. Glass is its only smooth dielectric.
          float plate=floor(info.x+.5);
          vec2 room=tile*(plate<.5 ? vec2(16.,12.) : plate<1.5 ? vec2(12.) : plate<2.5 ? vec2(16.,8.) : plate<3.5 ? vec2(8.,12.) : vec2(12.));
          vec2 cell=floor(room), within=fract(room), grain=fwidth(room);
          float pane=(1.-smoothstep(.05,.32,mask.r))*(1.-mask.g);
          float near=1.-smoothstep(.3,.85,max(grain.x,grain.y));
          // Every pane hangs a hair out of true, so each throws back its own sky.
          vec3 tilt=normalize(N+near*.05*((hash(cell)-.5)*tangent+vec3(0.,hash(cell+7.3)-.5,0.)));
          vec3 mirror=reflect(v,tilt);
          float fresnel=.05+.95*pow(1.-clamp(-dot(v,tilt),0.,1.),4.);
          vec3 sky=mix(mieHaze(vec3(.36,.37,.52),dot(mirror,sun)),vec3(.13,.16,.33),smoothstep(.02,.62,mirror.y));
          sky*=.34+.66*smoothstep(-.32,.06,mirror.y);
          sky+=vec3(5.2,2.7,1.1)*pow(max(dot(mirror,sun),0.),210.);
          // Tenants: tungsten, neutral and cold offices on part-occupied floors,
          // brightest under the ceiling and dimmed by the odd blind.
          float shift=hash(vec2(cell.y,31.7));
          float rented=mix(.05,.33,info.z)*(.45+1.3*shift);
          float kelvin=.72*hash(cell+19.1)+.28*shift;
          float dim=.3+.95*hash(cell+3.7)*hash(cell.yx+11.9);
          vec3 office=mix(mix(vec3(1.5,.58,.17),vec3(1.16,.86,.53),smoothstep(.12,.56,kelvin)),vec3(.47,.78,1.12),smoothstep(.66,.8,kelvin));
          float lit=mix(rented,step(hash(cell+53.9),rented)*dim*(.62+.55*within.y),near);
          office=mix(vec3(1.04,.72,.47),office,near);
          col=mix(col,vec3(.014,.021,.033)*(.7+.6*hash(cell+71.)),pane*.74);
          col+=office*lit*pane*(1.-fresnel)*.92+sky*fresnel*pane;
          col+=vec3(1.42,.61,.21)*mask.b;
        } else if (info.x>6.5) {
          // hotCore: the line of sight passes near the filament or it does not.
          float reach=length(cross(core,v))/max(.13,.00165*distanceToEye);
          float hotCore=exp(-3.6*reach*reach);
          col=mix(beacon*(1.1+7.4*pulse),mix(beacon,vec3(1.,.95,.86),.86)*(2.+8.5*pulse),hotCore);
          lamp=.86;
        } else if (info.x>5.5) col*=.52+.26*sin(metres.y*15.);
        else if (info.x>5.1) {
          // The beacon scorches the last metre of its own mast.
          float tip=pow(climb,9.);
          col+=beacon*tip*(.16+1.5*pulse);
          lamp=.6*tip;
        }
        // Each ring sinks a step deeper. The air beyond is bluer and, towards
        // the sun, brighter than anything standing in it.
        float depth=skylineHaze(distanceToEye,cameraPosition.y,p.y);
        vec3 air=mieHaze(mix(vec3(.37,.36,.47),vec3(.31,.29,.44),smoothstep(-8.,46.,p.y)),mu);
        float haze=min(.9,.02+.94*depth)*(1.-lamp);
        gl_FragColor=vec4(mix(col,air,haze),1.);
      }`
  });
  m.customProgramCacheKey=()=>"bz:skyline:mie-fresnel-hotcore";
  const city=new THREE.InstancedMesh(g,m,matrices.length);
  city.name="City"; city.renderOrder=7;
  matrices.forEach((mat,i)=>city.setMatrixAt(i,mat));
  group.add(city);
  return ()=>{ city.dispose(); g.dispose(); m.dispose(); };
}
