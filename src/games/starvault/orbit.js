import * as T from "three";
import { hotCore, inject, translucent } from "../../pbr-craft.js";
import { rings, length, radius } from "./race.js";

export const center=d=>29*Math.sin(d/102)+11*Math.sin(d/56);
export const rise=d=>6*Math.sin(d/82)-4*Math.sin(d/45);
export const yaw=d=>-Math.atan((center(d+1)-center(d-1))/2);

// A camera-centred sky keeps the horizon effectively at infinity. Intersect
// the tilted dust plane in planet radii so the far arc passes behind the limb.
function sky(root){
  const globe=new T.Mesh(new T.SphereGeometry(1250,32,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;
      float hash(vec2 p){return fract(sin(dot(p,vec2(34.51,73.16)))*4358.53);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 v=normalize(ray);
        vec2 p=(v.xy/max(.1,-v.z)-vec2(.19,.16))/.395;
        p=mat2(.955,-.296,.296,.955)*p;
        float r=length(p),h=abs(r-1.);
        vec3 col=mix(vec3(.022,.026,.115),vec3(.34,.16,.52),exp(-3.8*abs(v.y-.02)));
        col+=vec3(.2,.17,.42)*noise(v.xy*6.)*noise(v.xy*13.);
        vec2 cell=v.xy*275.;
        col+=step(.978,hash(floor(cell)))*(1.-smoothstep(.05,.36,length(fract(cell)-.5)));
        float light=clamp(.42-.54*p.x+.45*p.y,0.,1.);
        col+=vec3(.55,.64,.91)*exp(-6.*h)*light;
        col+=vec3(1.,.69,.41)*exp(-3.8*length(p-vec2(-.92,.39)));
        if(r<1.){
          float z=sqrt(1.-r*r);
          vec2 uv=vec2(p.x,p.y+.23*z);
          float b=uv.y+.042*noise(uv*8.)+.014*noise(uv*24.);
          float band=.6*noise(vec2(b*17.,1.))+.25*noise(vec2(b*55.,4.))+.15*sin(b*212.);
          vec3 cloud=mix(vec3(.39,.16,.53),vec3(1.,.61,.39),band+.24);
          col=mix(vec3(.068,.045,.21),cloud,smoothstep(-.15,.78,light-.64*z));
          col+=vec3(.65,.79,1.)*pow(1.-z,3.)*(.32+light);
        }
        float dust=length(vec2(p.x,p.y*5.3));
        if((r>1. || p.y<0.) && dust>1.24 && dust<2.65){
          float alpha=.48+.17*sin(79.*dust)+.12*sin(203.*dust);
          if(dust>2.18 || dust<1.47)alpha*=.46;
          if(abs(dust-1.92)<.044 || abs(dust-2.28)<.06)alpha*=.05;
          col=mix(col,vec3(1.,.82,.67),alpha);
        }
        gl_FragColor=sRGBTransferEOTF(vec4(max(col,0.),1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  globe.renderOrder=-10;
  root.add(globe);
  return globe;
}

export function createOrbit(root,difficulty,low,sun,detail){
  const globe=sky(root);
  const basic=color=>new T.MeshBasicMaterial({color,side:T.DoubleSide});
  const cyan=basic(0x35f6ff),lime=basic(0xcaff25),white=basic(0xf3ffff),dark=basic(0x141731);
  const road=detail(new T.MeshStandardMaterial({color:0x414678,roughness:.57,metalness:.19}),
    "panel",{project:"position.xz",scale:.16,bump:.39,cavity:.65});
  const edge=basic(0x7664ed);
  const fin=detail(new T.MeshStandardMaterial({color:0x6554c8,metalness:.22,roughness:.38}),
    "panel",{uv:"vCraftUv*vec2(1.,5.)",bump:.44});
  translucent(fin,{sun,tint:0x9674ff,thin:.52});
  const plasma=color=>hotCore(translucent(new T.MeshStandardMaterial({
    color,emissive:color,emissiveIntensity:2.85,roughness:.26,
  }),{sun,tint:color,thin:.42}),{white:.19,prism:12});
  function strip(x,w,y,material){
    const points=[],indices=[];
    for(let d=-30;d<=length+240;d+=3){
      const i=points.length/3;
      for(const offset of [-w/2,w/2])points.push(center(d)+x+offset,rise(d)+y,-d);
      if(i)indices.push(i-2,i-1,i,i,i-1,i+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(points,3));
    g.setIndex(indices);
    const mesh=new T.Mesh(g,material);
    if(material===road){
      g.computeVertexNormals();
      mesh.receiveShadow=!low;
    }
    root.add(mesh);
  }
  strip(0,20,-.22,dark);
  for(const x of [-6,0,6]){
    strip(x,5.75,0,road);
    for(const s of [-1,1]){
      strip(x+s*2.78,.065,.012,edge);
      strip(x+s*1.96,.11,.012,dark);
    }
  }
  const batches=new Map(),part=new T.Object3D();
  function block(m,d,x,y,w,h,l,angle=0,tilt=0){
    part.position.set(center(d)+x,rise(d)+y,-d);
    part.rotation.set(0,yaw(d)+angle,tilt,"YXZ");
    part.scale.set(w,h,l);
    part.updateMatrix();
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m).push(part.matrix.clone());
  }
  for(const s of [-1,1]){
    strip(s*9.48,.78,.04,cyan);
    strip(s*9.48,.44,.05,white);
    strip(s*10.5,1,.13,dark);
    for(let d=4;d<length+100;d+=12){
      block(cyan,d,s*3,.035,.12,.025,3.6);
      block(edge,d,s*10,.42,.7,.85,5);
      if((d-4)%60===0){
        const h=18+9*Math.cos(d*.013);
        block(dark,d,s*15,h*.35,3,h*1.4,4,0,-s*.24);
        block(cyan,d-2.1,s*15,h*.35,.32,h*1.32,.16,0,-s*.24);
        block(white,d-2.2,s*15,h*.35,.47,2,.2,0,-s*.24);
        block(fin,d,s*19,h*.41,1,h*1.7,2,0,-s*.24);
      }
    }
  }
  for(const ring of rings){
    for(const s of [-1,1])for(let j=0;j<3;j++){
      block(lime,ring.d-6-j*3,ring.x+s*.79,.055,1.94,.04,.36,-s*.56);
    }
  }
  for(let i=-9;i<=9;i++)block(white,length+(i%2),i,.07,1,.04,1);
  for(const [material,matrices] of batches){
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    root.add(mesh);
  }
  const hoops=[],r=radius(difficulty);
  for(const [size,tube,m] of [[r+.23,.26,dark],[r,.17,plasma(0xafff24)],[r+.48,.07,plasma(0x27eaff)]]){
    const mesh=new T.InstancedMesh(new T.TorusGeometry(size,tube,6,low?36:64),m,rings.length);
    rings.forEach(({d,x},i)=>{
      part.position.set(center(d)+x,rise(d)+1.64,-d);
      part.rotation.set(0,0,0);
      part.scale.setScalar(1);
      part.updateMatrix();
      mesh.setMatrixAt(rings.length-1-i,part.matrix);
    });
    root.add(mesh);
    hoops.push(mesh);
  }
  // Thin, violet dust in the ribbon plane, fading into the planet's limb.
  const dust=[];
  for(let i=1;i<=(low?120:360);i++){
    const d=i*17.19;
    dust.push(Math.sin(d)*48,Math.sin(i*3.7)*7+3,-(d%152));
  }
  const motes=new T.Points(new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute(dust,3)),
    new T.PointsMaterial({size:.115,color:0xd3bfff,transparent:true,opacity:.48,depthWrite:false,blending:T.AdditiveBlending}));
  // Wrap behind the lens for real parallax as the pod accelerates.
  motes.frustumCulled=false;
  motes.material.onBeforeCompile=shader=>{
    shader.vertexShader=inject(shader.vertexShader,"#include <begin_vertex>",
      "transformed.z=cameraPosition.z-mod(cameraPosition.z-position.z,152.);");
  };
  root.add(motes);
  return (camera,next)=>{

    globe.position.copy(camera.position);
    // Drop passed hoops before the chase camera flies through their rims.
    for(const mesh of hoops)mesh.count=rings.length-next;
  };
}
