import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { filter } from "./assets.js";

// Roof anchors, in metres. The pair on each roof also holds a banner above
// the parapet. The positive normal of each pair faces into the arena.
export const rooftops={
  testsite:[[-14.6,6.45,-1,Math.PI/2],[14.6,6.45,1,-Math.PI/2]],
  depot:[[-5,5.65,-19.8,0],[5,5.65,19.8,Math.PI]],
  spiredistrict:[[-7.47,3.8,0,Math.PI/2],[7.47,3.8,0,-Math.PI/2]],
  canyonoutpost:[[-27.63,11.28,9,Math.PI/2],[27.63,11.28,-9,-Math.PI/2]],
  coastalmeridian:[[-12,12.56,-14.5,0],[12,12.56,-14.5,0]],
  neonquay:[[-8,4.64,-7.43,0],[8,4.64,-7.43,0],[-8,4.64,7.43,Math.PI],[8,4.64,7.43,Math.PI]],
  chromehelix:[[0,7.2,-12.5,0],[0,7.2,12.5,Math.PI],[-32.62,7.72,0,Math.PI/2],[32.62,7.72,0,-Math.PI/2]],
  neorebirth:[[-3,8.9,13.64,0],[-3,8.9,-19.64,Math.PI],[-27,3.5,52.6,0],[93,3,26.5,0]],
  froststation:[[0,6.4,10.35,0],[0,6.4,-10.35,Math.PI],[28.6,7.2,-15.2,0],[-32,5.4,12.3,Math.PI]],
  citadelruins:[[0,10.8,-22.4,0],[-18,13.2,-21.95,0],[18,13.2,-21.95,0],[-16,7.2,8,Math.PI/2],[16,7.2,8,-Math.PI/2]],
  skydeck:[[-14,6.25,-1.9,0],[14,6.25,1.9,Math.PI]],
  verdantnexus:[[0,8.8,-17,0],[-165,14.8,-133,0]],
};

// Woven cloth. Deform the tangents along with the free edge so
// light travels across each fold, including when viewed from the reverse.
function wovenFlag(wind,atlas,daylight) {
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{clock:wind,linen:{value:atlas}},
    vertexShader:`attribute vec3 wind;uniform float clock;
    varying vec2 tex;varying vec3 clothNormal,viewDir,toLamp;varying float crease;
    vec3 drape(vec2 st) {
      float u=st.x,v=st.y,t=clock*3.42+wind.z;
      float w=10.3*u-t+1.16*v+.53*sin(4.3*v+t*.34);
      float ripple=sin(w)+.39*sin(2.24*w+t*.69-2.1*v)+.17*sin(3.75*w+v*4.12);
      float slack=.5+.5*sin(t*.42+u*2.);
      float reach=3.32*u-u*u*(.23+.13*slack);
      float drop=1.66*v-u*(.21+.21*slack)+u*u*.12*sin(w*1.32+v);
      float depth=(.23+.14*slack)*sqrt(max(0.,u))*ripple;
      // Diagonal tension creases converge on the two attachment rings.
      depth+=.091*sin(u*21.+v*9.-t*.72)*sin(v*3.14159)*(1.-u);
      return vec3(reach,drop,depth);
    }
    void main() {
      tex=uv;
      vec3 sheet=drape(uv),du=drape(uv+vec2(.003,0.))-sheet,dv=drape(uv+vec2(0.,.003))-sheet;
      mat3 basis=mat3(vec3(wind.y,0.,-wind.x),vec3(0.,1.,0.),vec3(wind.x,0.,wind.y));
      vec3 p=position+basis*(sheet-vec3(uv*vec2(3.32,1.66),0.));
      clothNormal=basis*normalize(cross(du,dv));
      toLamp=basis*(vec3(0.,-.92,.12)-sheet);
      crease=sheet.z;
      viewDir=cameraPosition-p;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`uniform sampler2D linen;
    varying vec2 tex;varying vec3 clothNormal,viewDir,toLamp;varying float crease;
    void main() {
      vec3 n=normalize(clothNormal)*(gl_FrontFacing?1.:-1.);
      float px=max(.0001,fwidth(tex.y));
      float stripe=abs(tex.y-.5)-1./6.;
      vec3 dye=mix(vec3(.76,.72,.64),tex.y>.5?vec3(.014,.018,.024):vec3(.014,.141,.061),
                   smoothstep(-px,px,stripe));
      float wedge=tex.x*1.5+abs(tex.y-.5)-.5;
      float edge=max(.0001,fwidth(wedge));
      dye=mix(vec3(.345,.023,.031),dye,smoothstep(-edge,edge,wedge));
      // The offline edition has no atlas. Keep the same folds and lighting
      // and use the mean fibre reflectance of the Rough Linen sample.
      ${atlas && daylight ? `
      float thread=.34*textureLod(linen,tex*vec2(2.,1.),clamp(log2(px*512.),0.,4.)).r;` : atlas ? `
      vec2 uv=vec2(.629,.879)+tex*vec2(.242,.117);
      float thread=textureLod(linen,uv,clamp(log2(px*120.),0.,3.)).r;` : "float thread=.22;"}
      float hem=min(2.*min(tex.x,1.-tex.x),min(tex.y,1.-tex.y));
      float seam=min(wedge>0.?abs(stripe):1.,min(abs(wedge)*.69,abs(hem-.016)));
      float stitch=1.-smoothstep(.001,.002+px,seam);
      ${daylight ? `
      float key=dot(n,normalize(vec3(.62,.59,.52)));
      vec3 sky=vec3(.43,.52,.64);
      vec3 uplight=vec3(1.,.82,.55)*(.26+1.36*max(0.,key)+.66*abs(key));` : `
      float key=dot(n,normalize(vec3(-.67,.67,.32)));
      vec3 sky=vec3(.34,.445,.62)*(.42+1.24*max(0.,key)+.29*abs(key));
      // The warm lamp grazes the cloth. Folds facing away transmit a
      // fraction of the incident light through the weave.
      float incidence=dot(n,normalize(toLamp));
      float lamp=(.43+2.48*max(incidence,0.)+.91*abs(incidence))/(.57+.37*dot(toLamp,toLamp));
      vec3 uplight=vec3(.95,.58,.32)*lamp;`}
      float sheen=pow(1.-clamp(abs(dot(n,normalize(viewDir))),0.,1.),3.);
      vec3 fibre=dye*(sky+uplight)*(.66+.54*crease+1.35*thread)*(1.-.31*stitch);
      vec3 fuzz=vec3(.1,.14,.19)*(.025+.68*sheen+.05*stitch)+.023*uplight;
      gl_FragColor=vec4(fibre+fuzz*(.57+thread*1.9),1.);
    }`,
  });
}

export function palestine(group,id,wind,owned,props) {
  if(!rooftops[id]) return;
  const district=id==="neonquay" || id==="chromehelix";
  const daylight=["citadelruins","canyonoutpost","coastalmeridian","spiredistrict"].includes(id);
  const woven=district || daylight;
  const night=district || id==="froststation" || id==="neorebirth";
  const cloth=[], steel=[], signs=[], lamps=[];
  function batch(parts,material,name) {
    const geo=mergeGeometries(parts);
    parts.forEach(p=>p.dispose());
    const mesh=new THREE.Mesh(geo,material);
    mesh.name=name;owned.push(mesh);group.add(mesh);
  }
  const size=2.96;
  for (const [x,y,z,a] of rooftops[id]) {
    const seat=g=>g.rotateY(a).translate(x,y,z);
    signs.push(seat(new THREE.PlaneGeometry(5.84,1.46).translate(0,.97,0)));
    if(woven) for(const h of [.23,1.71])
      steel.push(seat(new THREE.BoxGeometry(5.96,.065,.12).translate(0,h,0)));
    for (const side of [-1,1]) {
      const u=side*size;
      steel.push(seat(new THREE.CylinderGeometry(.034,.057,4.74,12).translate(u,2.37,0)),
        seat(new THREE.SphereGeometry(.073,12,8).translate(u,4.74,0)),
        seat(new THREE.CylinderGeometry(.108,.13,.23,10).translate(u,.115,0)));
      if(woven) for(const h of [2.93,4.53])
        steel.push(seat(new THREE.CylinderGeometry(.062,.062,.071,8).translate(u,h,0)));
      if(night) {
        steel.push(seat(new THREE.BoxGeometry(.44,.14,.29).translate(u,1.89,0)));
        lamps.push(seat(new THREE.BoxGeometry(.39,.052,.254).translate(u,1.982,0)));
      }
      // Carry the fabric out over the avenue, clear of the stairs above it.
      const angle=id==="spiredistrict"?-.34:0;
      const flag=seat(new THREE.PlaneGeometry(3.32,1.66,32,10).translate(1.685,3.73,0).rotateY(angle).translate(u,0,0));
      const attr=new THREE.BufferAttribute(new Float32Array(flag.attributes.position.count*3),3);
      for(let i=0;i<attr.count;i++) attr.setXYZ(i,Math.sin(a+angle),Math.cos(a+angle),x*.43+u*.61);
      flag.setAttribute("wind",attr);
      cloth.push(flag);
    }
  }
  batch(steel,new THREE.MeshStandardMaterial({color:0xa8a59c,metalness:.76,roughness:.31}),"Roof poles");
  if(night) batch(lamps,new THREE.MeshBasicMaterial({color:new THREE.Color(4,1.6,.35)}),"Flag uplights");
  // The daylight awnings carry the full linen tile. Night markets reserve a
  // smaller swatch inside their billboard texture.
  const linen=woven && props?.getObjectByName(daylight?"cloth":"billboard")?.material.map;
  batch(cloth,woven ? wovenFlag(wind,linen,daylight) : new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{clock:wind},
    vertexShader:`attribute vec3 wind;uniform float clock;varying vec2 tex;varying float light;
    void main(){
      tex=uv;vec3 p=position;
      float t=clock*3.65+wind.z,w=uv.x*8.-t+uv.y*.8;
      float fold=sin(w)+.26*sin(2.36*w+.9*t+uv.y);
      float tension=uv.x*(.23+.057*sin(t*.37));
      p.xz+=wind.xy*fold*tension;
      p.xz-=vec2(wind.y,-wind.x)*uv.x*(.11+.09*sin(t*.43+uv.x*4.));
      p.y+=uv.x*(.075*sin(w*1.43)-.17*uv.x);
      light=.9+.21*cos(w)+.065*cos(2.36*w+.9*t+uv.y);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`varying vec2 tex;varying float light;
    void main(){
      vec3 c=tex.y<1./3.?vec3(.002,.235,.072):tex.y<2./3.?vec3(.97):vec3(.006,.008,.013);
      float d=tex.x*1.5+abs(tex.y-.5)-.5;
      float aa=max(.0001,fwidth(d));
      c=mix(vec3(.89,.009,.035),c,smoothstep(-aa,aa,d));
      float hem=min(min(tex.y,1.-tex.y),1.-tex.x);
      ${night ? "c+=vec3(.12,.069,.018)*pow(1.-tex.y,3.)+.013;c*=1.57;" : ""}
      gl_FragColor=vec4(c*light*(.86+.14*smoothstep(.0,.011,hem)),1.);
    }`,
  }),"Palestinian flags");
  if(typeof document==="undefined") {signs.forEach(s=>s.dispose());return;}
  const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=256;
  const c=canvas.getContext("2d");
  c.scale(.5,.5);
  c.fillStyle="#101618";c.fillRect(0,0,2048,512);
  for (const y of [40,472]) for(let x=0;x<=2048;x+=64) {
    for(let k=-3;k<=3;k++) {
      const d=(3-Math.abs(k))*9;
      c.fillStyle="#e43440";
      c.fillRect(x+k*9-4,y-d-4,8,8);c.fillRect(x+k*9-4,y+d-4,8,8);
    }
    c.fillStyle="#fff2d5";c.fillRect(x-5,y-5,10,10);
  }
  if(district) {
    c.strokeStyle="#616469";c.lineWidth=6;c.strokeRect(6,6,2036,500);
  } else if(night) {
    c.shadowBlur=19; c.shadowColor="#38efff";
    c.strokeStyle="#62ebff"; c.lineWidth=12; c.strokeRect(7,7,2034,498);
  }
  c.textAlign="center";c.textBaseline="middle";c.fillStyle="#fff6e2";
  c.font="bold 148px Arial, sans-serif";c.fillText("FREE PALESTINE",1024,170);
  c.direction="rtl";c.font="bold 146px Arial, sans-serif";c.fillText("فلسطين حرة",1024,350);
  if(district) {
    c.fillStyle="rgba(0,0,0,.24)";
    for(let i=0;i<512;i+=6) c.fillRect(0,i,2048,2);
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;filter(map);
  const panel=daylight ? new THREE.MeshStandardMaterial({map,roughness:.92,side:THREE.DoubleSide}) : district
    ? new THREE.MeshStandardMaterial({map,roughness:.51,metalness:.21,emissiveMap:map,emissive:0xffead4,emissiveIntensity:.84})
    : new THREE.MeshBasicMaterial({map,color:night?new THREE.Color(3,2.7,2.4):0xffffff});
  batch(signs,panel,"Free Palestine · فلسطين حرة");
}
