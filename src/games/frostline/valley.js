import * as T from "three";
import { gates, length, radius } from "./race.js";

export const center=d=>14*Math.sin(d/86)+6*Math.sin(d/49);
export const snow=d=>-.18*d+3*Math.cos(d/53);
const point=(d,x,y=0)=>[center(d)+x,snow(d)+y,-d];

// Batch the faceted landscape in short sections for frustum and distance culling.
function facets(group){
  const positions=[],colors=[];
  const tint=new T.Color();
  function tri(a,b,c,color){
    positions.push(...a,...b,...c);
    tint.set(color);
    for(let i=0;i<3;i++) colors.push(tint.r,tint.g,tint.b);
  }
  function quad(a,b,c,d,color,other=color){
    tri(a,b,c,color); tri(a,c,d,other);
  }
  function finish(){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    group.add(new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})));
  }
  return {tri,quad,finish};
}

export function createValley(root, difficulty, low){
  let state=721;
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const vista=new T.Group();
  root.add(vista);
  const sky=new T.Mesh(new T.SphereGeometry(1300,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
    void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;
    void main(){
      vec3 n=normalize(ray);
      float r=distance(n,normalize(vec3(.31,.274,-1.)));
      vec3 c=mix(vec3(.97,.82,.62),vec3(.14,.56,.96),smoothstep(-.13,.17,n.y));
      c=mix(c,vec3(.012,.12,.52),smoothstep(.1,.53,n.y));
      c+=vec3(1.,.78,.42)*(.62*exp(-6.*r)+.65*exp(-34.*r)+2.*(1.-smoothstep(.033,.035,r)));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  }));
  vista.add(sky);
  const peaks=facets(vista);
  // Broken arêtes with bright windward faces and blue shaded gullies.
  for(let i=-16;i<=16;i++){
    const x=i*57, z=-620-rand()*170, h=75+rand()*130;
    const summit=[x,h,z];
    let prev;
    for(let j=-9;j<=9;j++){
      const k=j/9, dx=k*210;
      const foot=[x+dx,-170,z+130+rand()*90];
      const cap=[x+dx*.44+rand()*20,h*.43+rand()*57-40,z+45+rand()*55];
      const light=rand()*.6+k>.26;
      const ridge=[(x+cap[0])*.5+Math.sin(j*117)*12,(h+cap[1])*.5,(z+cap[2])*.5];
      if(prev){
        peaks.tri(summit,prev.ridge,ridge,light?0xfff9ed:0x99badf);
        peaks.tri(prev.ridge,ridge,prev.cap,light?0xfff4df:0x83a6d6);
        peaks.tri(prev.cap,ridge,cap,light?0xe6effa:0x6a8cbe);
        peaks.quad(prev.cap,cap,foot,prev.foot,light?0xd9ecff:0x5276a6,light?0xacc9ec:0x799cca);
      }
      prev={foot,cap,ridge};
    }
  }
  peaks.finish();
  // Keep the skyline behind the course haze.
  vista.children[1].material.fog=false;
  const sections=[];
  for(let start=-200;start<=length+200;start+=200){
    const group=new T.Group();
    root.add(group);
    sections.push({start,group});
    const {tri,quad,finish}=facets(group);
    function stripe(d,e,x,w,color,h=.055){
      quad(point(d,x-w,h),point(d,x+w,h),point(e,x+w,h),point(e,x-w,h),color);
    }
    function spire(d,x,y,w,h,lit,shade,n=6){
      const [a,b,c]=point(d,x,y);
      const peak=[a,b+h,c];
      const edge=j=>[a+w*Math.sin(j*2*Math.PI/n),b,c+w*Math.cos(j*2*Math.PI/n)];
      for(let j=0;j<n;j++) tri(peak,edge(j),edge(j+1),j<n/2?lit:shade);
    }
    for(let d=start;d<start+200;d+=4){
      const e=d+4;
      quad(point(d,-14),point(d,14),point(e,14),point(e,-14),0xe5f4ff,0xe1f1ff);
      for(const side of [-1,1]){
        const bank=(t,x,y)=>point(t,side*x,y);
        const crest=t=>bank(t,37,7+4*Math.cos(t*.055+side));
        quad(bank(d,13),bank(e,13),crest(e),crest(d),0xcde5fa,0xb1d4f5);
        quad(crest(d),crest(e),bank(e,105,24),bank(d,105,24),0x90b5db);
        stripe(d,e,side*11.9,.16,0x1582be);
        stripe(d,e,side*12.5,.065,0x39cbef);
        const x=rand()*11;
        tri(bank(d,x,.04),bank(d,x+.18,.04),bank(e,x+.4,.04),0xbddbf4);
        if(d%16===0){
          const p=(x,h)=>bank(d,x,h);
          quad(p(12,0),p(12.25,0),p(12.25,2.3),p(12,2.3),0x12365d);
          quad(p(12.25,2.3),p(13.2,2.3),p(13.2,1.55),p(12.25,1.25),0xff4b17);
          tri(p(12,.06),p(12.3,.06),bank(d-1,9,.06),0x83addd);
        }
        if(rand()<.64){
          const x=16+rand()*24, h=5+rand()*11;
          spire(d,side*x,-2,3+rand()*5,h,0x7fe6ff,0x2886bd,5);
          spire(d,side*x,h*.47,2,h*.39,0xffffff,0xb9edff,5);
        }
        for(let j=0;j<(low?1:3);j++){
          const x=19+rand()*38, h=4+rand()*12, y=(x-14)*.28-2;
          const t=d+rand()*4;
          for(let layer=0;layer<4;layer++){
            const base=y+h*.2*layer, w=h*(.22-layer*.035);
            spire(t,side*x,base,w,h*.39,0x17616c,0x12385a);
            spire(t,side*x,base+h*.068,w*.9,h*.34,0xf6fcff,0x94badd);
          }
        }
      }
    }
    if(start>=0 && start<length && start%400===0){
      const d=start+90;
      const arch=(i,r,z)=>point(d+z,r*Math.cos(i*Math.PI/16),r*Math.sin(i*Math.PI/16)-1);
      for(let i=0;i<16;i++){
        const p=(j,r)=>arch(j,r,-3), q=(j,r)=>arch(j,r,4);
        quad(p(i,15),p(i+1,15),p(i+1,20),p(i,20),0x58cbea,0xa2edff);
        quad(p(i,15),q(i,15),q(i+1,15),p(i+1,15),0x166b9a,0x2198c7);
        tri(p(i,20),p(i+1,20),arch(i+.3,20+rand()*4,-2),0xf1ffff);
        tri(p(i,15),p(i+.6,15),arch(i+.4,12+rand()*2,-2),0x6beaff);
      }
    }
    for(const {d,x,jump} of gates.filter(g=>g.d>=start && g.d<start+200)){
      const w=radius(difficulty);
      const p=(a,b,z=0)=>point(d+z,x+a,b);
      const color=jump?0xffbf00:0xff4612;
      for(const side of [-1,1]){
        const flag=(u,h,z=0)=>p(side*(w+u+.06*h),h,z);
        for(const [lo,hi,tint] of [[0,1,0x142f51],[1,5,color],[5,5.4,0xffffff],[5.4,6.6,color]]){
          quad(flag(0,lo),flag(.94,lo),flag(.94,hi),flag(0,hi),tint);
        }
        tri(flag(0,3,-.04),flag(.87,3.7,-.04),flag(.87,2.3,-.04),0xffffff);
        tri(p(side*w,.07),p(side*(w+1),.07),p(side*w-4,.07,-2),0x94b9e4);
      }
      quad(p(-w,.08),p(w,.08),p(w,.08,-.75),p(-w,.08,-.75),color);
      if(jump){
        quad(p(-w,.09,-10),p(w,.09,-10),p(w,1),p(-w,1),0xffbe14);
        for(const side of [-1,1]) quad(p(0,.87,-2),p(side*w,.58,-5),p(side*w,.4,-7),p(0,.69,-4),0xfffcde);
      }
    }
    if(start===length){
      for(let i=-12;i<12;i++) for(let j=0;j<2;j++)
        quad(...[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([x,y])=>point(start,x,6+y)),(i+j)%2?0xffffff:0x112549);
      for(const x of [-12,12]) spire(start,x,0,.65,10,0xff5120,0xe93118);
    }
    finish();
  }
  return (d,camera)=>{
    vista.position.copy(camera.position);
    for(const section of sections) section.group.visible=section.start<=d+400 && section.start+200>=d-25;
  };
}
